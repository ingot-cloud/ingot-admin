"""前端站点配置。只允许受支持的入口、可信 DNS 名和有界参数进入代理配置。"""
import ipaddress
import re
from pathlib import Path

import yaml

ENDS = ("platform", "tenant")


def require(value, message):
    if not value:
        raise ValueError(message)
    return value


class SiteLoader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):
        data = super().construct_mapping(node, deep)
        require(len(data) == len(node.value), "站点配置包含重复字段")
        return data


def dns(name):
    require(isinstance(name, str) and len(name) <= 253 and
            all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", item)
                for item in name.split(".")), "请输入小写主机名")
    require(not re.fullmatch(r"[\d.]+", name), "域名模式需要 DNS 名称")
    return name


def host(value):
    try:
        return str(ipaddress.IPv4Address(str(value)))
    except ValueError:
        return dns(value)


def port(value):
    require(type(value) is int and 0 < value < 65536, "端口须为 1 至 65535 的整数")
    return value


def ident(value):
    require(isinstance(value, str) and re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,48}", value), "站点、项目或网络标识无效")
    return value


def render(template, **values):
    text = template
    for name, value in values.items():
        text = text.replace("@" + name + "@", str(value))
    require(not re.search(r"@[A-Z_]+@", text), "模板存在未设置的参数")
    return text


class Site:
    def __init__(self, file):
        self.path = Path(file).resolve()
        data = yaml.load(self.path.read_text(encoding="utf-8"), Loader=SiteLoader)
        self.profile = ident(data["profile"])
        self.env = data["environment"]
        require(self.env in ("test", "prod") and (self.profile not in ("test", "prod") or
                self.profile == self.env), "请核对站点环境")
        self.trust_source = data["build"]["frontendTrust"]
        self.trust = self.path.parent / self.trust_source
        self.arch = data["build"].get("platform", "linux/amd64").removeprefix("linux/")
        require(self.arch in ("arm64", "amd64"), "无效站点架构")
        docker = data.get("docker", {})
        self.project = ident(docker.get("project", "ingot-web-" + self.profile))
        self.network = ident(docker.get("backendNetwork", "ingot-net"))
        self.proxy = ident(docker.get("proxyNetwork", "nginx-proxy"))
        self.cfg = cfg = data["ingress"]
        self.mode = cfg["mode"]
        self.tls = cfg["tls"]
        allowed = {"STANDALONE": ("PRIVATE_CA", "IMPORT"), "EXTERNAL": ("EXTERNAL",),
                   "NGINX_PROXY": ("PROXY_CERT", "ACME")}
        require(self.tls["mode"] in allowed.get(self.mode, ()), "入口与证书模式不兼容")
        self.standalone = self.mode == "STANDALONE"
        same_ip = cfg.get("addressType", "DOMAIN") == "IP"
        require(cfg.get("addressType", "DOMAIN") in ("DOMAIN", "IP") and
                not (same_ip and self.mode == "NGINX_PROXY"), "请选择支持的地址类型")
        self.bind = str(ipaddress.IPv4Address(cfg.get("bind", "0.0.0.0")))
        self.hosts, self.ports, self.authorities = {}, {}, {}
        for end in ENDS:
            item = cfg[end]
            name = str(ipaddress.IPv4Address(cfg["address"])) if same_ip else dns(item["host"])
            require(not same_ip or not ipaddress.IPv4Address(name).is_unspecified, "需填写浏览器实际访问 IP")
            number = port(item.get("port", 443))
            if self.mode == "NGINX_PROXY":
                require(number == 443, "nginx-proxy 模式使用代理 HTTPS 443 端口，双端口请选择独立入口")
            self.hosts[end], self.ports[end] = name, number
            self.authorities[end] = name if number == 443 else f"{name}:{number}"
        require(len(set(self.authorities.values())) == 2 and
                (same_ip or len(set(self.hosts.values())) == 2), "需要不同域名或同一 IP 两个不同端口")
        if self.mode == "NGINX_PROXY":
            for end in ENDS:
                self.proxy_env(end)
        self.origins = {k: "https://" + v for k, v in self.authorities.items()}
        gateway = data.get("gateway", {})
        self.gateway = f"{host(gateway.get('host', 'ingot-gateway'))}:{port(gateway.get('port', 7980))}"
        nginx = data.get("nginx", {})
        self.file_center = None
        if "fileCenter" in nginx:
            fc = nginx["fileCenter"]
            require(isinstance(fc, dict) and set(fc) == {"version", "host", "port"} and
                    fc["version"] == "FC1", "文件入口必须绑定 FC1 版本及固定内网服务")
            self.file_center = f'{host(fc["host"])}:{port(fc["port"])}'
            require(self.file_center != self.gateway, "FC1 不能复用业务 Gateway 入口")
        size = str(nginx.get("clientMaxBodySize", "100m"))
        require(re.fullmatch(r"[1-9]\d{0,5}[kKmMgG]?", size), "上传大小无效")
        self.settings = dict(MAX_BODY=size, CONNECT=port(nginx.get("proxyConnectTimeout", 10)),
                             READ=port(nginx.get("proxyReadTimeout", 60)))

    def nacos(self, source):
        doc = yaml.load(Path(source).read_text(encoding="utf-8"), Loader=SiteLoader)
        bff = doc["ingot"]["bff"]
        apps = bff["apps"]
        require(len(apps) == 2 and {app["app-id"] for app in apps} == {e + "-admin" for e in ENDS},
                "核对原 Nacos 双入口注册")
        bff["require-https"] = True
        for app in apps:
            end = app["app-id"].split("-")[0]
            require(app["domain"] == end.upper(), "入口权限域不匹配")
            app["origin"] = self.origins[end]
        return yaml.safe_dump(doc, allow_unicode=True, sort_keys=False)

    def proxy_env(self, end):
        name = self.hosts[end]
        result = {"VIRTUAL_HOST": name, "VIRTUAL_PORT": "3000", "ENABLE_HTTP_ON_MISSING_CERT": "false"}
        if self.tls["mode"] == "ACME":
            key = self.tls.get("hostVariable", "ACME_HOST")
            require(key in ("ACME_HOST", "LETSENCRYPT_HOST"), "未知 ACME 环境变量")
            result[key] = name
        else:
            cert = self.cfg[end].get("certName", self.tls.get("certName"))
            if cert:
                require(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,200}", cert), "代理证书名称无效")
                result["CERT_NAME"] = cert
        return result
