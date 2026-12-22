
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
from render_file_pool import private_config
from site_profile import Site
import web


class SiteTest(unittest.TestCase):
    def test_shared_file_limits(self):
        text = private_config("minio", 9000, replicas=2)
        for listener in (5544, 5545):
            self.assertIn(f"server ingot-file:{listener}; server ingot-file-2:{listener};", text)
        self.assertEqual(text.count("limit_conn fc_originals 5;"), 1)
        self.assertEqual(text.count("zone=fc_originals:256k"), 1)
        self.assertIn("proxy_ssl_name ingot-file;", text)
        self.assertIn("proxy_ssl_verify on;", text)
        for pool in ("control", "data"):
            self.assertIn(f"upstream ingot_file_{pool} {{\n    zone fc_{pool}_peers 256k;", text)
        self.assertEqual(text.count("proxy_next_upstream "), text.count("proxy_next_upstream off;"))
        self.assertGreater(text.count("proxy_next_upstream off;"), 0)
        self.assertNotIn("proxy_next_upstream error", text)
        for count in (True, 0, -1, 3):
            with self.assertRaises(ValueError):
                private_config("minio", 9000, replicas=count)
        with self.assertRaises(ValueError):
            private_config("ingot-file-2", 9000)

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

    def test_file_center_is_opt_in_and_has_one_trusted_hop(self):
        directory = Path(__file__).resolve().parents[2] / "nginx"
        disabled = compose.ingress_config(self.site, directory, "")
        self.assertNotIn("fc1_private", disabled)
        self.assertNotIn("fc_h1_", disabled)
        self.assertIn("location /files/ { return 404; }", disabled)
        self.data["nginx"] = dict(fileCenter=dict(version="FC1", host="file-edge", port=9443))
        site = self.save()
        config = compose.ingress_config(site, directory, "")
        self.assertEqual(config.count("upstream fc1_private"), 1)
        self.assertEqual(config.count("limit_conn_zone $fc_h1_client "), 1)
        self.assertEqual(config.count("limit_conn_zone $fc_h1_stream "), 1)
        self.assertEqual(config.count("limit_conn fc_h1_batches 4;"), 2)
        self.assertNotIn("limit_conn_zone $http_cookie", config)
        self.assertNotIn("auth_request ", config)
        self.assertEqual(config.count("js_access fc.authorize;"), 2)
        self.assertEqual(config.count("js_import fc "), 1)
        self.assertNotIn("fc1_private", compose.app_config(site, directory, "", "tenant"))
        site.standalone = False
        for end in ("tenant", "platform"):
            config = compose.app_config(site, directory, "", end)
            self.assertIn("proxy_ssl_verify on", config)
            self.assertEqual(config.count("limit_conn_zone $fc_h1_stream "), 1)
            self.assertEqual(config.count("limit_conn fc_h1_streams 5;"), 5)
            self.assertEqual(config.count("limit_conn fc_h2_streams 16;"), 5)
            self.assertEqual(config.count("limit_conn fc_total_streams 32;"), 5)
            self.assertIn('"10.0.0.5:18080" platform;', config)
            self.assertIn('"10.0.0.5:18081" tenant;', config)
            self.assertEqual(config.count("error_page 598 = @fc_h1_busy;"), 2)
            self.assertIn("add_header Retry-After 3 always;", config)
            self.assertIn("location ^~ /api/file/v1/", config)
            self.assertIn("proxy_pass http://ingot_gateway/", config)
            self.assertIn("internal;", config)
        self.data["nginx"]["fileCenter"]["host"] = "file-edge; invalid"
        with self.assertRaises(ValueError):
            self.save()

    def test_file_pool_has_no_business_fallback(self):
        self.data["nginx"] = dict(fileCenter=dict(version="FC1", host="ingot-gateway", port=7980))
        with self.assertRaises(ValueError):
            self.save()
        private = private_config("store", 9000, False)
        self.assertNotIn("ingot-file-gateway", private)
        self.assertNotIn("ingot-gateway:7980", private)
        self.assertIn("server ingot-file:5544;", private)
        self.assertIn("server ingot-file:5545;", private)
        self.assertIn("ssl_verify_client on;", private)
        self.assertIn("proxy_pass http://store:9000/;", private)
        self.assertIn("proxy_set_header Host store:9000;", private)
        self.assertIn("proxy_pass https://store/;", private_config("store", 443))
        for value in ("", "ingot-gateway", "host; return 200"):
            with self.assertRaises(ValueError):
                private_config(value, 9000)

    def test_file_download_budget_applies_only_to_authorized_transfers(self):
        directory = Path(__file__).resolve().parents[2] / "nginx"
        outer = (directory / "file.locations.conf").read_text()
        auth = outer.split("location = /_ingot_file/authorize {")[1].split("\n}")[0]
        self.assertIn("error_page 502 504 = @fc_control_offline;", outer)
        read = outer.split("location ^~ /_ingot_file/read/ {")[1].split("location ^~ /_ingot_file/read/thumbnail/")[0]
        self.assertIn("proxy_intercept_errors on;", read)
        self.assertIn("error_page 502 504 = @fc_control_offline;", read)
        public = outer.split('location ~ "^/files/v1/public/')[1].split("\n}")[0]
        self.assertIn("error_page 502 504 =503 /_ingot_file/page?code=503;", public)
        unavailable = outer.split("location @fc_control_offline {")[1].split("\n}")[0]
        self.assertIn("return 503", unavailable)
        self.assertIn("FileUnavailable", unavailable)
        self.assertIn("application/json", unavailable)
        self.assertIn("client_max_body_size 64m;", auth)
        self.assertIn("proxy_pass_request_body off;", auth)
        shared = outer.split('location ~ "^/files/v1/shared/')[1].split("\n}")[0]
        self.assertIn("access_log off;", shared)
        self.assertIn("error_log /dev/null crit;", shared)
        self.assertIn("proxy_pass_request_headers off;", shared)
        self.assertIn("proxy_set_header X-FC-Share $fc_share;", shared)
        self.assertNotIn("Cookie", shared)
        self.assertNotIn("Authorization", shared)
        self.assertNotIn("Referer", shared)
        self.assertIn("proxy_set_header If-Match $http_if_match;", outer)
        self.assertIn("proxy_set_header X-FC-Part $fc_part;", auth)
        self.assertIn("set $fc_download public_image;", outer)
        self.assertIn("set $fc_download public_document;", outer)
        for path in ("read", "nav-read"):
            read = outer.split(f"location ^~ /_ingot_file/{path}/ {{")[1].split("\n}")[0]
            self.assertIn("internal;", read)
            self.assertIn("proxy_buffering off;", read)
            self.assertIn("proxy_ignore_client_abort off;", read)
            self.assertIn("proxy_pass_request_headers off;", read)
            self.assertIn("proxy_set_header X-FC-Download $fc_download;", read)
        edge = (directory / "edge.inc").read_text()
        self.assertIn('proxy_set_header Connection "";', edge)
        self.assertIn("proxy_ssl_verify on;", edge)
        self.assertIn("proxy_buffer_size 32k;", edge)
        private = (directory / "file.private.conf.template").read_text()
        self.assertIn("server @FILE_CONTROL@;", private)
        self.assertEqual(private.count(":256k"), 6)  # 兼容 16 KiB 内存页的 Nginx 共享区
        self.assertNotIn("ingot_file_gateway", private)
        self.assertEqual(private.count("proxy_pass https://ingot_file_control"), 5)
        self.assertEqual(private.count("proxy_pass https://ingot_file_data;"), 1)
        for config, prefix in ((outer, "/api"), (private, "")):
            batch = config.split("location = " + prefix + "/file/v1/thumbnails/batch {")[1].split("\n    }")[0]
            self.assertIn("proxy_connect_timeout 500ms;", batch)
            self.assertIn("proxy_read_timeout 2s;", batch)
            self.assertIn("proxy_ignore_client_abort off;", batch)
        self.assertIn("proxy_pass_header X-Accel-Redirect;", batch)
        self.assertIn("location ^~ /_ingot_file/read/thumbnail/", outer)
        self.assertIn("proxy_read_timeout 30s;", edge)
        self.assertNotIn("proxy_pass http://ingot_gateway;", private)
        self.assertIn('"GET:GET:download" download;', private)
        self.assertIn('default "";', private)
        transfer = private.split("location ^~ /inner/file/v1/transfers/ {")[1].split("\n    }")[0]
        for rule in ("limit_req zone=fc_downloads burst=4;", "limit_conn fc_originals 5;",
                     "limit_req_status 429;", "limit_conn_status 429;"):
            self.assertIn(rule, transfer)
            self.assertEqual(private.count(rule), 1)
        blob = private.split("location ^~ /_ingot_file/blob/ {")[1].split("\n    }")[0]
        self.assertIn("limit_conn fc_image_slots 16;", transfer)
        self.assertIn("limit_conn fc_document_slots 2;", transfer)
        self.assertIn('proxy_set_header Connection "";', blob)
        self.assertIn("access_log /dev/stdout fc_transfer;", blob)
        log = private.split("log_format fc_transfer ")[1].split(";")[0]
        for sensitive in ("$request_uri", "$uri", "$args", "$http_cookie", "$http_authorization"):
            self.assertNotIn(sensitive, log)
        for rule in ("proxy_buffering on;", "proxy_max_temp_file_size 0;", "proxy_limit_rate 8m;",
                     "limit_rate 8m;", "proxy_ignore_client_abort off;"):
            self.assertIn(rule, blob)
        self.assertIn("add_header Retry-After 3 always;", private)
        self.assertIn('"code":"FileThrottled"', private)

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
