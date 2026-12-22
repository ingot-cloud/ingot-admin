"""同一私有网络的 FC1 文件代理。所有副本须通过 ingot-file 服务证书校验。"""
import argparse
import sys
from pathlib import Path

# 交付物按目录验摘要，直接执行也不能在模板目录留下 __pycache__。
if __name__ == "__main__":
    sys.dont_write_bytecode = True

from site_profile import host, port, render, require


def private_config(storage, number, tls=True, replicas=1):
    require(type(replicas) is int and replicas in (1, 2), "文件副本数须与部署清单一致")
    address = host(storage)
    require(address not in {"ingot-gateway", "ingot-file-gateway", "ingot-file", "ingot-file-2",
                            "ingot-iam", "ingot-member", "ingot-auth"},
            "存储地址不能指向应用服务")
    protocol, standard = ("https", 443) if tls else ("http", 80)
    authority = address if port(number) == standard else f"{address}:{number}"
    # 源码位于 web/tools，交付包位于 nginx/tools。
    template = Path(__file__).resolve().parents[1].with_name("nginx") / "file.private.conf.template"
    # 在同一私有代理内分配控制和消费，不为每个 File 创建新的下载额度。
    def upstream(listener):
        return "; server ".join(f"{name}:{listener}" for name in ("ingot-file", "ingot-file-2")[:replicas])

    return render(template.read_text(), FILE_CONTROL=upstream(5544), FILE_DATA=upstream(5545),
                  STORAGE_HOST=authority, STORAGE_ORIGIN=f"{protocol}://{authority}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("storage")
    parser.add_argument("port", type=int)
    parser.add_argument("--replicas", type=int, choices=(1, 2), default=1)
    parser.add_argument("--private-http", action="store_true", help="仅限与 File 配置一致的隔离内网 HTTP 存储")
    args = parser.parse_args()
    print(private_config(args.storage, args.port, not args.private_http, args.replicas), end="")
