#!/usr/bin/env python3
"""运维容器负责验证和生成候选记录。宿主机负责调用 Docker 并提交已验版本。"""
import argparse
import contextlib
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import ssl
import socket
import sys
import tarfile
import time
import uuid

import yaml
from cryptography import x509
from cryptography.x509.verification import VerificationError

import certificates
from bundle import image_refs, package, sha, trust_input, validate
from compose import compose
from site_profile import ENDS, Site, require


STATE = Path("/state")
BUNDLE = Path("/bundle")


def parse():
    parser = argparse.ArgumentParser(allow_abbrev=False, description=__doc__)
    parser.add_argument("action", choices=["init-ca", "issue", "import", "check-cert", "nacos", "site",
                                          "plan", "apply", "rollback", "verify", "status", "restore",
                                          "check-package", "check", "probe", "renew"])
    for key in ("ca-dir", "key", "chain", "roots", "nacos", "host-state", "record", "ca"):
        parser.add_argument("--" + key, type=Path)
    parser.add_argument("--cert")
    parser.add_argument("--days", type=int, default=90)
    parser.add_argument("--min-days", type=int, default=0)
    parser.add_argument("--sha256")
    parser.add_argument("--swarm", action="store_true")
    parser.add_argument("--desktop", action="store_true")
    parser.add_argument("--timeout", type=int, default=60)
    parser.add_argument("--image", action="append", default=[])
    return parser.parse_args()


def write(path, value):
    with path.open("x", encoding="utf-8") as f:
        json.dump(value, f, indent=2)
        f.write("\n")


def check_cert(site, state, version, minimum):
    require(re.fullmatch("[0-9a-f]{24}", version or "") and minimum >= 0, "请指定有效 --cert 及最低有效期")
    path = state / "tls" / version
    print("证书到期", certificates.verify(path, site.hosts.values(), minimum), file=sys.stderr)
    return path


def read_record(state, name):
    require(re.fullmatch("[0-9a-f]{12}", name), "部署记录无效")
    folder = state / "releases" / name
    record = json.loads((folder / "record.json").read_text())
    require(record["id"] == name, "部署记录编号不匹配")
    require(all(sha(folder / k) == v for k, v in record["files"].items()), "历史配置被修改")
    for digest in record.get("mounts", []):
        require(sha(state / "configs" / (digest + ".conf")) == digest, "只读代理配置有变化")
    return record


def probe(record, ca, timeout, desktop=False):
    context = ssl.create_default_context(cafile=str(ca) if ca else None)
    deadline = time.monotonic() + timeout
    for end, authority in record["origins"].items():
        while True:
            try:
                with contextlib.closing(http.client.HTTPSConnection(
                        authority.removeprefix("https://"), context=context, timeout=4)) as conn:
                    # Docker Desktop 的容器回环地址与宿主机分离。只改变连接目标，
                    # Host、SNI、证书身份及 Origin 仍使用站点声明值。
                    if desktop and conn.host == "127.0.0.1":
                        conn._create_connection = lambda addr, *a, **kw: socket.create_connection(
                            ("host.docker.internal", addr[1]), *a, **kw)
                    conn.connect()
                    if record["cert"]:
                        version = hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest()[:24]
                        require(version == record["cert"], "实际生效的证书版本与目标不符")
                    conn.request("GET", "/login/")
                    res = conn.getresponse()
                    require(res.status == 200 and hashlib.sha256(res.read()).hexdigest() == record["index"][end],
                            end + " 登录页与交付版本不符")
                    # 不携带 Cookie。BffAuthAPI.me 对未登录用户返回 401，Host 未注册时 Gateway 会返回 403。
                    conn.request("GET", "/api/bff/auth/me", headers={"Accept": "application/json", "Origin": authority})
                    res = conn.getresponse()
                    require(res.status == 401 and "application/json" in res.getheader("Content-Type", "").lower(),
                            f"{end} 未登录探测得到 HTTP {res.status}，请核对 Gateway、BFF 和 origin")
                    require(isinstance(json.loads(res.read()), dict), end + " 未收到 BFF JSON 响应")
                print(end, authority, "HTTPS、登录页、API 分流通过")
                break
            except (OSError, http.client.HTTPException, ValueError):
                if time.monotonic() >= deadline:
                    raise
                time.sleep(1)


def release(args, site, state, previous):
    bundle = BUNDLE
    web = validate(site, bundle, args.sha256)
    cert = args.cert or (previous or {}).get("cert")
    if site.standalone:
        tls = check_cert(site, state, cert, args.min_days)
    else:
        require(not args.cert, "外部代理自行管理证书")
        cert, tls = None, None
    refs = dict((previous or {}).get("refs", {}))
    index = dict((previous or {}).get("index", {}))
    if set(web["apps"]) != set(ENDS):
        require(previous and previous["trust"] == web["trust"] and previous["origins"] == site.origins
                and previous.get("arch", web["arch"]) == web["arch"],
                "单端更新需要已验双端基线且入口和信任策略不变")
    if args.action == "apply":
        refs.update(image_refs(web, args.image, args.swarm))
    else:
        refs.update({name: item.get("digest", item["local"]) for name, item in web["images"].items() if name != "tools"})
    index.update({name: sha(bundle / name / "index.html") for name in web["apps"]})
    rid = uuid.uuid4().hex[:12]
    folder = state / "releases" / rid
    folder.mkdir(parents=True)
    model = compose(site, bundle, folder, refs, tls, args.swarm, args.host_state)
    write(folder / "compose.json", model)
    if args.nacos:
        (folder / "in-bff-apps.yml").write_text(site.nacos(args.nacos))
    versions = dict((previous or {}).get("versions", {}))
    versions.update({name: web["version"] for name in web["apps"]})
    record = dict(id=rid, project=site.project, profile=site.profile, environment=site.env,
                  versions=versions, arch=web["arch"],
                  mounts=[] if args.swarm else [sha(p) for p in folder.glob("*.conf")],
                  mode=site.mode, swarm=args.swarm, origins=site.origins, cert=cert, refs=refs,
                  trust=web["trust"], version=web["version"], index=index, manifest=args.sha256,
                  parent=previous["id"] if previous else None,
                  files={p.name: sha(p) for p in folder.iterdir()})
    write(folder / "record.json", record)
    print("候选配置", args.host_state / "releases" / rid, site.origins, file=sys.stderr)
    return record


def operate(args, site, state):
    pointer = state / "current"
    current = read_record(state, pointer.read_text().strip()) if pointer.exists() else None
    if current:
        require((current["project"], current["profile"], current["environment"], current["swarm"], current["mode"]) ==
                (site.project, site.profile, site.env, args.swarm, site.mode), "项目、站点、环境或入口模式与历史状态不符")
    if args.action == "status":
        print(json.dumps(current, ensure_ascii=False, indent=2))
        return
    if args.action in ("apply", "plan"):
        require(args.host_state and args.host_state.is_absolute(), "请指定宿主状态目录")
        candidate = release(args, site, state, current)
    else:
        require(current, "没有已验版本")
        if args.action == "rollback":
            require(current["parent"], "无可回退记录")
            candidate = read_record(state, current["parent"])
        else:
            candidate = current
        if args.action in ("verify", "renew"):
            require(candidate["origins"] == site.origins, "当前入口地址不符")
        require(candidate["trust"] == hashlib.sha256(trust_input(site).encode()).hexdigest(),
                "已保存版本信任策略不符合本站要求")
        if args.action == "renew":
            require(site.standalone and current["manifest"] == args.sha256, "换证请使用当前 STANDALONE 交付包")
        elif site.standalone:
            check_cert(site, state, candidate["cert"], args.min_days)
    print(candidate["id"], candidate["cert"] or "-")


def main():
    os.umask(0o077)
    args = parse()
    require(args.timeout > 0 and 0 <= args.min_days <= 3650, "超时或最低有效期无效")
    if args.action == "probe":
        return probe(json.loads(args.record.read_text()), args.ca, args.timeout, args.desktop)
    if args.action == "check-package":
        package(BUNDLE, args.sha256)
        return
    site = Site("/site.yaml")
    if args.action == "site":
        proxy = site.proxy if site.mode == "NGINX_PROXY" else "-"
        require(not any(c in str(site.trust) for c in "\t\n\r"), "信任路径无效")
        print(site.project, site.network, proxy, site.mode, site.tls["mode"],
              site.trust_source, sep="\t")
        return
    site.trust = Path("/trust.json")
    if args.action == "nacos":
        print(site.nacos(args.nacos), end="")
        return
    if args.action == "check":
        validate(site, BUNDLE, args.sha256)
        return
    if args.action == "init-ca":
        return certificates.provision(site, STATE, args)
    require(not STATE.stat().st_mode & 0o077, "站点状态目录权限应为 0700")
    if args.action in ("issue", "import"):
        with contextlib.redirect_stdout(sys.stderr):
            version = certificates.provision(site, STATE, args)
        print(version)
    elif args.action == "check-cert":
        check_cert(site, STATE, args.cert, args.min_days)
    else:
        operate(args, site, STATE)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, OSError, VerificationError, x509.ExtensionNotFound,
            yaml.YAMLError, tarfile.TarError, http.client.HTTPException) as exc:
        sys.exit("入口操作未完成：" + str(exc))
