
"""站点工具单元验收。仅使用临时目录和本进程创建的证书，不操作 Docker 或系统信任。"""
import contextlib
import hashlib
import io
import json
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch

from cryptography.x509.verification import VerificationError
import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import bundle
import certificates
import compose
from site_profile import Site
import web


class SiteTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.state = self.base / "state"
        self.state.mkdir()
        self.ca = self.base / "issuer"
        self.config = self.base / "frontend.yaml"
        self.data = dict(profile="test", environment="test", build=dict(frontendTrust="policy.json"),
                         ingress=dict(mode="STANDALONE", addressType="IP", address="10.0.0.5",
                                      platform=dict(port=18080), tenant=dict(port=18081), tls=dict(mode="PRIVATE_CA")))
        self.ingress = self.data["ingress"]
        self.site = self.save()
        self.refs = dict(platform="platform", tenant="tenant", ingress="ingress")

    def save(self):
        self.config.write_text(yaml.safe_dump(self.data))
        return Site(self.config)

    def issue(self, action, **kwargs):
        args = SimpleNamespace(action=action, ca_dir=self.ca, days=30, **kwargs)
        with contextlib.redirect_stdout(io.StringIO()):
            certificates.provision(self.site, self.state, args)

    def test_private_ca_and_import(self):
        self.issue("init-ca")
        with self.assertRaises(FileExistsError):
            self.issue("init-ca")
        self.issue("issue")
        issued, = (self.state / "tls").iterdir()
        self.assertFalse((issued / "ca.key").exists())
        self.assertEqual((issued / "server.key").stat().st_mode & 0o777, 0o600)
        web.check_cert(self.site, self.state, issued.name, 27)
        with self.assertRaises(VerificationError):
            certificates.verify(issued, ["10.0.0.6"])
        with self.assertRaises(ValueError):
            certificates.verify(issued, self.site.hosts.values(), 40)
        self.ingress["tls"]["mode"] = "IMPORT"
        self.site = self.save()
        self.state = self.base / "imported"
        with self.assertRaisesRegex(ValueError, "私钥不匹配"):
            self.issue("import", key=self.ca / "ca.key", chain=issued / "server.crt", roots=self.ca / "ca.crt")
        self.issue("import", key=issued / "server.key", chain=issued / "server.crt", roots=self.ca / "ca.crt")
        web.check_cert(self.site, self.state, issued.name, 0)

    def test_domains_share_443(self):
        self.ingress.update(addressType="DOMAIN", platform=dict(host="platform.example.test"),
                            tenant=dict(host="tenant.example.test"))
        self.site = self.save()
        self.assertEqual(self.site.origins["tenant"], "https://tenant.example.test")
        self.issue("init-ca")
        self.issue("issue")
        issued, = (self.state / "tls").iterdir()
        certificates.verify(issued, self.site.hosts.values())

    def test_reject_invalid_site(self):
        for port in (0, 18080, True, "9443", 65536):
            self.ingress["tenant"]["port"] = port
            with self.assertRaises(ValueError):
                self.save()
        self.ingress["tenant"]["port"] = 5001
        self.data["gateway"] = dict(host="gateway; include /tmp/any")
        with self.assertRaises(ValueError):
            self.save()
        self.config.write_text(self.config.read_text() + "profile: prod\n")
        with self.assertRaisesRegex(ValueError, "重复"):
            Site(self.config)

    def test_nacos_only_changes_origins_and_https(self):
        source = self.base / "in-bff-apps.yml"
        apps = [{"app-id": end + "-admin", "domain": end.upper(), "origin": "http://old.test",
                 "client-id": end + "-client"} for end in ("tenant", "platform")]
        source.write_text(yaml.safe_dump({"ingot": {"bff": {"apps": apps, "require-https": False}}}))
        original = source.read_bytes()
        expected = yaml.safe_load(original)
        expected["ingot"]["bff"]["require-https"] = True
        for app in expected["ingot"]["bff"]["apps"]:
            app["origin"] = self.site.origins[app["domain"].lower()]
        self.assertEqual(expected, yaml.safe_load(self.site.nacos(source)))
        self.assertEqual(original, source.read_bytes())

    def model(self, swarm=False):
        folder = self.state / "releases" / "trial"
        folder.mkdir(parents=True, exist_ok=True)
        site = self.save()
        with patch.object(compose, "ingress_config", return_value="ingress"), \
                patch.object(compose, "app_config", return_value="app"), \
                patch.object(Path, "read_text", return_value="headers"):
            return compose.compose(site, self.base, folder, self.refs, self.state, swarm)

    def test_standalone_publishes_only_tls(self):
        services = self.model()["services"]
        self.assertEqual([p["published"] for p in services["ingress"]["ports"]], [18080, 18081])
        self.assertTrue(all(m["read_only"] for m in services["ingress"]["volumes"]))
        self.assertEqual(services["tenant"]["networks"], ["web"])
        self.assertNotIn("ports", services["platform"])
        stack = self.model(swarm=True)
        self.assertEqual(len(stack["secrets"]), 2)
        self.assertTrue(stack["networks"]["web"]["driver_opts"]["encrypted"])

    def test_proxy_variables_and_external_bind(self):
        self.ingress.update(mode="NGINX_PROXY", addressType="DOMAIN", platform=dict(host="p.example.test"),
                            tenant=dict(host="t.example.test"), tls=dict(mode="PROXY_CERT", certName="example.test"))
        services = self.model()["services"]
        self.assertNotIn("ingress", services)
        self.assertEqual(services["tenant"]["environment"]["CERT_NAME"], "example.test")
        self.assertNotIn("ports", services["platform"])
        for name in ("ACME_HOST", "LETSENCRYPT_HOST"):
            self.ingress.update(tls=dict(mode="ACME", hostVariable=name))
            env = self.model()["services"]["platform"]["environment"]
            self.assertEqual(env[name], env["VIRTUAL_HOST"])
            self.assertNotIn("CERT_NAME", env)
        self.ingress.update(mode="EXTERNAL", tls=dict(mode="EXTERNAL"))
        self.ingress["tenant"]["bindPort"] = 8777
        with self.assertRaises(ValueError):
            self.model()
        self.ingress["bind"] = "127.0.0.1"
        self.assertEqual(self.model()["services"]["tenant"]["ports"][0]["host_ip"], "127.0.0.1")

    def test_manifest_integrity_and_profile(self):
        file = self.base / "web.json"
        file.write_text(json.dumps(dict(schema=2, environment="prod")))
        with self.assertRaisesRegex(ValueError, "摘要"):
            bundle.validate(self.site, self.base, "0" * 64)
        with self.assertRaisesRegex(ValueError, "不兼容"):
            bundle.validate(self.site, self.base, bundle.sha(file))

    def test_anonymous_probe_rejects_unregistered_host_or_missing_api(self):
        record = dict(cert=None, origins={"tenant": "https://admin.example.test:29443"},
                      index={"tenant": hashlib.sha256(b"index").hexdigest()})
        with patch.object(web.http.client, "HTTPSConnection") as connection:
            client = connection.return_value
            for code in (401, 403, 404):
                client.getresponse.side_effect = [
                    SimpleNamespace(status=200, read=lambda: b"index"),
                    SimpleNamespace(status=code, getheader=lambda *_: "application/json", read=lambda: b"{}"),
                ]
                if code == 401:
                    web.probe(record, None, 0)
                    client.request.assert_called_with("GET", "/api/bff/auth/me", headers={
                        "Accept": "application/json", "Origin": "https://admin.example.test:29443"})
                else:
                    with self.assertRaisesRegex(ValueError, str(code)):
                        web.probe(record, None, 0)

    def test_host_bind_paths_and_no_tools_service(self):
        folder = self.state / "releases" / "trial"
        folder.mkdir(parents=True)
        with patch.object(compose, "ingress_config", return_value="ingress"), \
                patch.object(compose, "app_config", return_value="app"), \
                patch.object(Path, "read_text", return_value="headers"):
            model = compose.compose(self.site, self.base, folder, self.refs,
                                    self.state / "tls" / "test", False, Path("/srv/ingot/test"))
        self.assertEqual(set(model["services"]), {"ingress", "tenant", "platform"})
        for svc in model["services"].values():
            for mount in svc["volumes"]:
                self.assertTrue(mount["source"].startswith("/srv/ingot/test/"))
                self.assertTrue(mount["read_only"])
                self.assertNotIn("ca.key", mount["source"])

    def test_image_identity_and_roles(self):
        web_data = {"images": {"tools": {}, "tenant": {"local": "local", "id": "id", "imageId": "cfg"}},
                    "arch": "arm64", "apps": {"tenant": "dist"}, "trust": "t", "nginx": "nginx", "action": "pack"}
        image = "tenant|cfg|arm64|linux|t|dist"
        self.assertEqual(bundle.image_refs(web_data, [image], False), {"tenant": "cfg"})
        for rows in ([], [image, image], [image.replace("cfg", "wrong")], [image.replace("dist", "bad")],
                     [image.replace("arm64", "amd64")], [image.replace("tenant", "tools")]):
            with self.assertRaises(ValueError):
                bundle.image_refs(web_data, rows, False)

    def test_restore_rejects_changed_trust(self):
        (self.state / "current").write_text("prior")
        args = SimpleNamespace(action="restore", swarm=False)
        prior = dict(project=self.site.project, profile=self.site.profile, environment=self.site.env,
                     swarm=False, mode=self.site.mode, id="prior", trust="old")
        with patch.object(web, "read_record", return_value=prior), patch.object(web, "trust_input", return_value="new"):
            with self.assertRaisesRegex(ValueError, "信任策略"):
                web.operate(args, self.site, self.state)
        self.assertEqual((self.state / "current").read_text(), "prior")


if __name__ == "__main__":
    unittest.main()
