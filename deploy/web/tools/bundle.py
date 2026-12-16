"""核验独立交接的 web.json 和实际前端载荷。"""
import base64
import hashlib
import json
import re
import tarfile
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from site_profile import ENDS, require


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def tree(folder):
    require(folder.is_dir() and not folder.is_symlink(), "制品目录无效")
    digest = hashlib.sha256()
    for entry in sorted(folder.rglob("*"), key=lambda file: file.relative_to(folder).as_posix()):
        require(not entry.is_symlink(), "制品中禁止链接")
        if not entry.is_dir():
            require(entry.is_file(), "制品含特殊文件")
            digest.update(f"{entry.relative_to(folder).as_posix()}\0{sha(entry)}\n".encode())
    return digest.hexdigest()


def trust_input(site):
    policy = json.loads(site.trust.read_text())
    roots = policy["roots"]
    minimum = policy["minimumGeneration"]
    require(set(policy) == {"environment", "minimumGeneration", "roots"} and isinstance(roots, list)
            and policy["environment"] == site.env and type(minimum) is int and 1 <= minimum < 2**53
            and 1 <= len(roots) <= 2 and len(roots) == len(set(roots)), "前端信任策略无效")
    encoded = []
    for root in roots:
        raw = base64.b64decode(root, validate=True)
        key = serialization.load_der_public_key(raw)
        require(isinstance(key, ec.EllipticCurvePublicKey) and isinstance(key.curve, ec.SECP256R1)
                and len(raw) == 91 and base64.b64encode(raw).decode() == root, "需要标准 P-256 SPKI")
        encoded.append(base64.urlsafe_b64encode(raw).decode().rstrip("="))
    return ":".join(["ingot-h2-v1", site.env, str(minimum), *encoded])


def check_archive(file, item, arch):
    require(file.is_file() and not file.is_symlink() and sha(file) == item["sha256"], "镜像 TAR 摘要不符")
    with tarfile.open(file) as saved:
        entries = json.load(saved.extractfile("manifest.json"))
        require(len(entries) == 1 and entries[0]["RepoTags"] == [item["local"]], "镜像名称不匹配")
        config = saved.extractfile(entries[0]["Config"]).read()
        metadata = json.loads(config)
        require("sha256:" + hashlib.sha256(config).hexdigest() == item["imageId"]
                and metadata["architecture"] == arch and metadata["os"] == "linux", "镜像身份或架构不匹配")


def package(directory, expected):
    manifest = directory / "web.json"
    require(expected and not manifest.is_symlink() and sha(manifest) == expected, "请提供独立核验的 --sha256，清单缺失或摘要不一致")
    web = json.loads(manifest.read_text())
    require(web["schema"] == 3 and web["action"] in ("pack", "push"), "制品版本或方式不兼容")
    required = {"deploy.sh", "README.md", "frontend.example.yaml", "images.tsv"}
    require(set(web["deployment"]) == required, "部署材料缺失")
    for name in required:
        file = directory / name
        require(not file.is_symlink() and file.is_file() and sha(file) == web["deployment"][name],
                "部署文件校验失败 " + name)
    require(not (directory / "images").is_symlink(), "镜像目录禁止链接")
    ends = set(web["apps"])
    require(ends and ends <= set(ENDS) and set(web["images"]) ==
            (ends | {"tools"} | ({"ingress"} if web["mode"] == "STANDALONE" else set())), "镜像与所选应用不符")
    for folder in ("nginx", "proxy"):
        require(tree(directory / folder) == web[folder], "代理模板校验失败")
    for name, digest in web["apps"].items():
        app = directory / name
        require(tree(app) == digest and (app / "index.html").is_file(), "前端目录校验失败")
    for name, item in web["images"].items():
        require(re.fullmatch(r"ingot-(?:admin|admin-platform|ingress|web-tools):[\w.-]+", item["local"]),
                "镜像本地引用无效")
        if web["action"] == "pack":
            require(item["file"] == f"images/{name}.tar", "镜像文件不匹配")
            check_archive(directory / item["file"], item, web["arch"])
        else:
            require(re.fullmatch(r"[\w./:-]+@sha256:[a-f0-9]{64}", item["digest"]), "缺少仓库固定摘要")
    rows = []
    for name, item in web["images"].items():
        rows.append("\t".join([name, web["action"], web["arch"], item.get("digest", item["local"]),
                               item["id"], item["imageId"], item["sha256"]]) + "\n")
    require((directory / "images.tsv").read_text() == "".join(rows), "镜像索引与清单不符")
    return web


def validate(site, directory, expected):
    web = package(directory, expected)
    require(web["environment"] == site.env and web["profile"] == site.profile
            and web["mode"] == site.mode and web["arch"] == site.arch, "制品与站点、环境或入口模式不兼容")
    marker = trust_input(site)
    require(web["trust"] == hashlib.sha256(marker.encode()).hexdigest(), "前端信任策略不匹配")
    for name in web["apps"]:
        occurrences = sum(p.read_text().count(marker) for p in (directory / name).rglob("*.js"))
        require(occurrences == 1, "前端 h2 构建输入不匹配")
    return web


def image_refs(web, inspected, swarm):
    refs = {}
    for line in inspected:
        name, identity, arch, os_name, trust, payload = line.split("|")
        item = web["images"][name]
        require(name != "tools" and name not in refs and arch == web["arch"] and os_name == "linux"
                and trust == web["trust"] and payload == web["apps"].get(name, web["nginx"]),
                "镜像架构、应用或环境标签不符")
        if web["action"] == "pack":
            require(identity in (item["id"], item["imageId"]), "本机镜像身份与交付不一致")
            refs[name] = item["local"] if swarm else identity
        else:
            refs[name] = item["digest"]
    require(set(refs) == set(web["images"]) - {"tools"}, "缺失已校验的应用镜像")
    return refs
