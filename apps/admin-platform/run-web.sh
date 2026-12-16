#!/usr/bin/env bash
set -euo pipefail

# 新交付物由目标端管理版本和证书，按双端清单或单端更新执行。
if [[ $# -gt 0 ]]; then
    root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
    exec bash "$root/deploy/web/deploy.sh" apply "$@"
fi

# 无参数保留旧版镜像约定。
version=${INNER_VERSION:-0.1.0}
service_name=ingot-platform-admin-${version}
image_name=docker-registry.ingotcloud.top/ingot/web-platform-admin:${version}
VIRTUAL_HOST=${VIRTUAL_HOST:-platform.ingotcloud.top}
VIRTUAL_PORT=3000

# 容器仅接入受控边缘所在网络，不发布明文端口；纯 IP 部署使用 deploy/same-origin 样例。
if [[ ${INGOT_OFFLINE:-false} != true ]]; then docker pull "$image_name"; fi
docker image inspect "$image_name" >/dev/null
case "${INGOT_PROXY_TLS:-LETSENCRYPT_HOST}" in
    ACME_HOST|LETSENCRYPT_HOST) tls_env="${INGOT_PROXY_TLS:-LETSENCRYPT_HOST}=$VIRTUAL_HOST" ;;
    PROXY_CERT) tls_env="CERT_NAME=${CERT_NAME:-$VIRTUAL_HOST}" ;;
    *) echo "不支持的代理证书模式" >&2; exit 1 ;;
esac
docker network inspect "${INGOT_PROXY_NETWORK:-ingot-net}" >/dev/null
if docker container inspect "${service_name}" >/dev/null 2>&1; then
    docker rm -f "${service_name}"
fi
docker run -d --name "${service_name}" --restart always \
    --pull=never --network "${INGOT_PROXY_NETWORK:-ingot-net}" \
    -e "VIRTUAL_HOST=${VIRTUAL_HOST}" \
    -e "VIRTUAL_PORT=${VIRTUAL_PORT}" \
    -e "$tls_env" \
    "${image_name}"
