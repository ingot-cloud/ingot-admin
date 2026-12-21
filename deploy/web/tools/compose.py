"""在候选目录内生成只读 Nginx 配置和独立的 Web 项目，不覆盖客户代理。"""
import hashlib

from site_profile import ENDS, port, render, require


def upstream(name, address):
    return (f"upstream {name} {{ zone {name} 64k; server {address} resolve; keepalive 32; }}\n")


def file_upstream(site, directory):
    apps = "\n    ".join(f'"{site.authorities[end]}" {end};' for end in ENDS)
    rules = (directory / "file.h1.conf").read_text().replace("# FC1_SITE_APPS", apps)
    return upstream("fc1_private", site.file_center) + rules


def file_locations(site, directory, template, security):
    marker = "include /etc/nginx/fc1-enabled/*.conf;"
    require(marker in template, "入口模板不支持 FC1")
    locations = ""
    if site.file_center:
        edge = (directory / "edge.inc").read_text()
        locations = (directory / "file.locations.conf").read_text().replace(
            "include /etc/nginx/fc1/edge.inc;", edge + "\n" + security)
    return template.replace(marker, locations)


def app_config(site, directory, security, end):
    base = (directory / "app.conf.template").read_text()
    gateway = ""
    api = "return 404;"
    guard = ""
    if not site.standalone:
        guard = (f'if ($http_host != "{site.authorities[end]}") {{ return 421; }}\n'
                 '    if ($http_x_forwarded_proto != "https") { return 421; }')
        gateway = "resolver 127.0.0.11 valid=3s ipv6=off;\n" + upstream("ingot_gateway", site.gateway)
        if site.file_center:
            gateway += file_upstream(site, directory)
        api = render((directory / "api.conf.template").read_text(), SECURITY=security,
                     PORT=site.ports[end], **site.settings)
    if not site.standalone:
        base = file_locations(site, directory, base, security)
    else:
        base = base.replace("include /etc/nginx/fc1-enabled/*.conf;", "")
    return render(base, API=api, UPSTREAM=gateway, GUARD=guard,
                  SECURITY="" if site.standalone else security, **site.settings)


def ingress_config(site, directory, security):
    blocks = ["resolver 127.0.0.11 valid=3s ipv6=off;\n", upstream("ingot_gateway", site.gateway)]
    if site.file_center:
        blocks.append(file_upstream(site, directory))
    template = file_locations(site, directory, (directory / "ingress.conf.template").read_text(), security)
    for end in ENDS:
        blocks.append(upstream("web_" + end, end + ":3000"))
        blocks.append(render(template, APP="web_" + end,
                             AUTHORITY=site.authorities[end], HOST=site.hosts[end],
                             PORT=site.ports[end], SECURITY=security, **site.settings))
    return "\n".join(blocks)


def compose(site, bundle, folder, refs, cert, swarm, host_state=None):
    security = (bundle / "proxy/application.security.conf").read_text()
    directory = bundle / "nginx"
    model = {"services": {}, "networks": {"backend": {"external": True, "name": site.network}}}
    if site.mode == "NGINX_PROXY":
        model["networks"]["proxy"] = {"external": True, "name": site.proxy}
    if site.standalone:
        model["networks"]["web"] = ({"driver": "overlay", "driver_opts": {"encrypted": "true"}}
                                     if swarm else {"internal": True})
    if swarm:
        model["version"] = "3.8"
        require(site.bind == "0.0.0.0", "Swarm 入口不能限定监听 IP，请配置节点防火墙")

    def mount(svc, name, file, target, private=False):
        # Docker 在宿主机解释 bind 源路径，永远不引用工具容器的 /state。
        if host_state is not None:
            file = host_state / file.relative_to(folder.parent.parent)
        if swarm:
            kind = "secrets" if private else "configs"
            source = name + "_" + folder.name
            model.setdefault(kind, {})[source] = {"file": str(file)}
            svc.setdefault(kind, []).append(dict(source=source, target=target, mode=0o400 if private else 0o444))
        else:
            svc.setdefault("volumes", []).append(dict(type="bind", source=str(file), target=target,
                                                      read_only=True, bind=dict(create_host_path=False)))

    def publish(svc, external, internal):
        mapping = dict(target=internal, published=external, protocol="tcp")
        if swarm:
            mapping["mode"] = "host"
        else:
            mapping["host_ip"] = site.bind
        svc.setdefault("ports", []).append(mapping)

    def service(name, text, networks):
        svc = dict(image=refs[name], networks=networks)
        model["services"][name] = svc
        if swarm:
            svc["deploy"] = dict(replicas=1, update_config=dict(failure_action="rollback"),
                                 placement={"constraints": ["node.role == worker"]})
        else:
            svc.update(restart="unless-stopped", pull_policy="never")
        path = folder / (name + ".conf")
        path.write_text(text)
        # Compose 以挂载路径判断容器是否重建。换证或单端更新时复用字节完全相同的配置。
        if not swarm:
            shared = folder.parent.parent / "configs"
            shared.mkdir(mode=0o700, exist_ok=True)
            cached = shared / (hashlib.sha256(path.read_bytes()).hexdigest() + ".conf")
            if not cached.exists():
                cached.write_bytes(path.read_bytes())
            require(cached.read_bytes() == path.read_bytes(), "已保存的入口配置有变化")
            path = cached
        mount(svc, name, path, "/etc/nginx/conf.d/default.conf")
        if site.file_center and (not site.standalone or name == "ingress"):
            # njs 在访问阶段检查预检响应，主配置只在启用 FC1 的最外层加载。
            main = folder / (name + ".nginx.conf")
            main.write_text("load_module modules/ngx_http_js_module.so;\nworker_processes auto;\n"
                            "events { worker_connections 2048; }\n"
                            "http { include /etc/nginx/mime.types; include /etc/nginx/conf.d/*.conf; }\n")
            mount(svc, name + "_main", main, "/etc/nginx/nginx.conf")
            entry = folder / (name + ".file-entry.js")
            entry.write_bytes((directory / "file-entry.js").read_bytes())
            mount(svc, name + "_entry", entry, "/etc/nginx/fc1/file-entry.js")
            credentials = folder.parent.parent / "fc1"
            require(not credentials.is_symlink(), "文件入口证书目录不能为链接")
            for item in ("ca.crt", "client.crt", "client.key"):
                source = credentials / item
                require(source.is_file() and not source.is_symlink(), "请提供文件入口双向认证材料")
                if item.endswith(".key"):
                    require(source.stat().st_mode & 0o077 == 0, "请限制文件入口私钥访问权限")
                mount(svc, "fc1_" + item.replace(".", "_"), source, "/etc/nginx/fc1/" + item, private=True)
        return svc

    for end in ENDS:
        svc = service(end, app_config(site, directory, security, end), ["web"] if site.standalone else ["backend"])
        if site.mode == "NGINX_PROXY":
            if site.proxy != site.network:
                svc["networks"].append("proxy")
            svc["environment"] = site.proxy_env(end)
        if site.mode == "EXTERNAL" and "bindPort" in site.cfg[end]:
            require(not swarm and site.bind != "0.0.0.0", "外部代理请使用私有网络或指定受限绑定地址")
            publish(svc, port(site.cfg[end]["bindPort"]), 3000)
    if site.mode == "EXTERNAL":
        bound = [cfg["bindPort"] for cfg in (site.cfg[end] for end in ENDS) if "bindPort" in cfg]
        require(len(set(bound)) == len(bound), "外部代理上游绑定端口重复")
    if site.standalone:
        svc = service("ingress", ingress_config(site, directory, security), ["backend", "web"])
        # 业务网可能也是 internal。唯有 HTTPS 入口需要可发布宿主机端口的 bridge。
        if not swarm:
            model["networks"]["edge"] = {"driver": "bridge"}
            svc["networks"].append("edge")
            svc["depends_on"] = list(ENDS)
        for number in sorted(set(site.ports.values())):
            publish(svc, number, number)
        for ext in ("crt", "key"):
            f = "server." + ext
            mount(svc, "tls_" + ext, cert / f, "/etc/ingot/tls/" + f, private=True)
    return model
