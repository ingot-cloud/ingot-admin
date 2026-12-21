"""本机隔离的 njs 预检故障注入。仅代理的控制、数据上游换成本容器回环，测试无需密钥。"""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import uuid


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def exercise(folder):
    source = Path(__file__).resolve().parents[2] / "nginx"
    for name in ("file-entry.js", "file.h1.conf"):
        shutil.copy(source / name, folder / name)
    locations = (source / "file.locations.conf").read_text()
    (folder / "file.locations.conf").write_text(
        locations.replace("https://fc1_private", "http://fc1_private"))
    (folder / "edge.inc").write_text("\n".join(line for line in (source / "edge.inc").read_text().splitlines()
                                              if not line.startswith("proxy_ssl_")))
    permit = "add_header X-FC-Permit " + str(uuid.uuid4()) + " always;"
    checks = []
    cases = []

    def case(status, expected, headers="", body=""):
        upload = str(uuid.uuid4())
        checks.append(f"if ($http_x_fc_upload = {upload}) {{ {headers} return {status} '{body}'; }}")
        cases.append((upload, expected))

    for status, code in [(400, "InvalidArgument"), (401, "IdentityInvalid"), (403, "ActionDenied"),
                         (404, "ObjectNotFound"), (409, "BFF_CONTEXT_CHANGED"), (410, "UploadExpired"),
                         (412, "CHALLENGE_REQUIRED"), (413, "FileLimitExceeded"), (429, "FileThrottled"),
                         (503, "AuthorizationUnavailable")]:
        body = dict(code=code, message="private details")
        headers = "add_header X-FC-Error " + code + " always;"
        if status == 412:
            headers += "add_header X-FC-Challenge pre-execution always;"
            body.update(data=dict(vcType="image", checkPath="/vc/image/check", scope="upload",
                                  scopeParam="In-Vc-Scope", passTokenParam="In-Vc-Pass-Token"))
        if status == 429:
            headers += "add_header Retry-After 2 always;"
        case(status, status, headers, json.dumps(body))
    case(412, 503, body='{"code":"CHALLENGE_REQUIRED"}')
    case(204, 503, permit)
    case(302, 503, "add_header Location /unsafe always;")
    case(200, 503)
    case(200, 503, "add_header X-FC-Permit invalid always;")
    case(200, 503, permit + permit)
    case(200, 503, permit, "extra")
    case(200, 503, permit + "add_header X-Accel-Redirect /unsafe always;")
    case(200, 201, permit)
    (folder / "nginx.conf").write_text("""
load_module modules/ngx_http_js_module.so;
worker_processes 1;
events {}
http {
    access_log off;
    include /etc/nginx/fc1/file.h1.conf;
    upstream fc1_private { server 127.0.0.1:8081; }
    server { listen 8080; include /etc/nginx/fc1/file.locations.conf; }
    server {
        listen 127.0.0.1:8081;
        default_type application/json;
        location = /inner/file/v1/transfer-checks {
            if ($request_method != POST) {return 405;}
            if ($content_length != "") {return 400;}
            """ + "\n".join(checks) + """
            return 500;
        }
        location /inner/file/v1/transfers/ { access_log /tmp/data.log; return 201; }
    }
}
""")
    image = os.environ.get("FC1_NGINX_IMAGE", "nginx:stable-alpine")
    container = docker("run", "-d", "--pull=never", "-p", "127.0.0.1::8080",
                       "-v", f"{folder}:/etc/nginx/fc1:ro", image, "nginx",
                       "-c", "/etc/nginx/fc1/nginx.conf", "-g", "daemon off;")
    try:
        port = int(docker("port", container, "8080/tcp").split(":")[-1])
        for upload, expected in cases:
            for attempt in range(40):
                try:
                    client = HTTPConnection("127.0.0.1", port, timeout=5)
                    client.request("PUT", "/files/v1/uploads/" + upload, b"payload")
                    reply = client.getresponse()
                    break
                except (ConnectionError, OSError):
                    if attempt == 39:
                        raise
                    time.sleep(.1)
            data = reply.read()
            client.close()
            assert reply.status == expected, (len(cases), expected, reply.status, data[:120])
            assert not reply.getheader("X-FC-Permit") and not reply.getheader("Location")
            assert b"private details" not in data
            if expected == 412:
                assert reply.getheader("X-FC-Challenge") == "pre-execution"
            if expected == 429:
                assert reply.getheader("Retry-After") == "2"
        assert len(docker("exec", container, "cat", "/tmp/data.log").splitlines()) == 1
        print(f"{len(cases)} 项预检通过，数据上游只收到一次合法请求")
    except Exception:
        print(docker("logs", container)[-500:])
        raise
    finally:
        docker("rm", "-fv", container)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        exercise(Path(temp))
