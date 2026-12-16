# 站点 HTTPS 入口操作

独立前端包和联合包的 `frontend/` 目录使用同一入口。服务器只需要 Docker、Docker Compose v2 或更新版本，以及系统自带的 Bash 和基础命令（含 sha256sum，macOS 可用 shasum）。无需安装 Python、pip、OpenSSL、Node 或 Java。平台、租户及 STANDALONE 入口常驻，`ingot-web-tools` 只在执行命令时启动，结束后自动移除容器。

## 验包与准备

1. 取得对应架构的完整目录。pack 适合断网部署，包含应用、入口与运维工具的镜像 TAR。push 需要可访问的镜像仓库及登录权限，目标机按固定摘要拉取。第 3 版清单与入口配套，旧包沿用原配工具。
2. 从可信发布记录独立取得 `deploy.sh` 和 `web.json` 的 SHA-256，分别设置为 `LAUNCHER_SHA256` 和 `WEB_SHA256`。联合交付时先核验整包，也可从已核准的 manifest.json 的 components.proxy.web 取得 launcherSha256 和 sha256。不要只信任同包 SHA256SUMS。
3. 在包目录内先校验入口，再运行入口。下例用 Linux Bash。更换包时重复验包。

```bash
set -e
umask 077
printf '%s  deploy.sh\n' "${LAUNCHER_SHA256:?}" | sha256sum -c -
export INGOT_WEB_SHA256="${WEB_SHA256:?}"
bash deploy.sh check-package
```

入口先检查 web.json、images.tsv 和工具镜像，按需载入工具。工具再检查交付材料、应用、代理模板与离线镜像。可用 `bash deploy.sh load` 提前载入所有镜像。离线不会自动从仓库拉取。请使用本机 Docker 引擎，保证 Compose 能访问本机挂载目录。

4. 将 `frontend.example.yaml` 复制到包外并修改为实际站点配置，另行放置核准的 frontend-trust.json。默认配置位置为 `/etc/ingot-web/frontend.yaml`，同目录下的 `state/` 保存部署记录和证书，`ca/` 保存独立签发材料。推荐为每个站点分别指定目录，目录权限 0700，密钥权限 0600 或 0400。勿把签发目录放入状态目录，勿将私钥放进制品或 Docker 镜像。
5. 准备独占的项目名、已建的 Docker 业务网络、可达的 Gateway 和匹配的 BFF 注册。核对实际网络名，Gateway 默认使用 `ingot-gateway:7980`。关闭后端直连端口、自动代理注册和 Traefik 对外路由。单独部署前端不会修改后端或发布 Nacos。

## 真实服务联调前置条件

- 确认 Gateway、BFF、Auth、IAM、Member 和 Security 已就绪。新站点先按后端维护手册初始化数据库、Nacos 和认证账本。入口的 STANDALONE 只控制 HTTPS 拓扑。仅在已确认使用单机 MySQL 的隔离环境，按后端配置流程选择 `INGOT_SECURITY_LEDGER_STORAGE_MODE=standalone`，确保维护工具和 Auth 使用同一拓扑。已有账本沿用现场策略。
- 组织切换有独立开关。验证前准备一个加入两个组织的测试账号，核实账本已启用切换。需要开启时由安全负责人执行 `allow-switch`，入口发布不会变更开关。
- 验证头像时预建资源桶（默认 `ingot-assets`），如使用下载中心还需预建下载桶（默认 `ingot-download`）。核实 IAM 和 Member 的 `MINIO_URL`。默认 `http://minio:9000` 通常只能从容器内访问。浏览器直接读取签名 URL 时，应使用后端和浏览器都能解析、访问并信任的 HTTPS 地址，签名后不要改写主机或端口。使用内网 CA 时分别配置 Java 和客户端信任。
- 同一浏览器先登录平台端，再登录租户端，检查两边受保护接口、组织切换和图片刷新回显。退出一端并刷新两端，确认另一端仍可访问自己的业务数据，最后退出另一端。

## STANDALONE 首装

配置与前端打包共用，可从包内 frontend.example.yaml 复制。以下例子部署在拥有 `192.168.10.20` 地址的服务器，两端分别使用 18443 和 19443。改为实际可达的 IP 和任意两个不同的空闲 TCP 端口，推荐绑定内网网卡。Docker Desktop 本机测试可将 address 与 bind 都写为 127.0.0.1。`build.platform` 按交付架构填 linux/amd64 或 linux/arm64。

```yaml
profile: test
environment: test
build:
  version: "1.0.0"
  platform: linux/amd64
  frontendTrust: ./frontend-trust.json
docker:
  project: ingot-web-test
  backendNetwork: ingot-net
gateway: { host: ingot-gateway, port: 7980 }
nginx: { clientMaxBodySize: 100m, proxyConnectTimeout: 10, proxyReadTimeout: 60 }
ingress:
  mode: STANDALONE
  addressType: IP
  address: 192.168.10.20
  bind: 192.168.10.20
  platform: { port: 18443 }
  tenant: { port: 19443 }
  tls: { mode: PRIVATE_CA }
```

双域名时用 `addressType: DOMAIN`，删除 address，分别配置 `platform: { host: platform.example.com, port: 443 }`、`tenant: { host: admin.example.com, port: 443 }`。两端可共用 443。IP 入口使用实际 IP SAN，双域名使用两个 DNS SAN。端口变化只需调整入口和后端 origin。IP 或域名变化需要证书覆盖新地址。Cookie 不按端口隔离，同 IP 两端只能放在同一可信站点。

`frontend-trust.json` 包含 environment、minimumGeneration 和 roots，使用后端已确认的 h2 公开策略。它与 HTTPS 根证书分别管理。每套真实环境单独保管，目标机不要从前端制品反推信任策略。

## 快捷安装

从已核验的包目录运行。`--config`、`--state`、`--ca-dir` 可分别覆盖下列环境变量，`--sha256` 可替代 INGOT_WEB_SHA256。先按现场情况调整路径，确保签发目录的父目录存在。

```bash
export INGOT_WEB_CONFIG=/etc/ingot-web/test/frontend.yaml
export INGOT_WEB_STATE=/srv/ingot-web/test
export INGOT_WEB_CA_DIR=/secure/ingot-web-test-ca
bash deploy.sh check
bash deploy.sh install
bash deploy.sh status
bash deploy.sh verify
```

- `check` 检查 Docker 网络、站点、信任输入和制品，传入 `--cert` 时还校验证书。`install` 用于双端首次安装，已有站点使用 `apply`。STANDALONE 配置 PRIVATE_CA 时首次自动生成 CA、签发服务器证书，已有 CA 则沿用。已有服务器证书版本可用 `install --cert <版本>`。NGINX_PROXY 和 EXTERNAL 跳过本地签发。
- 首装时如使用客户证书，把 tls.mode 设为 IMPORT，执行 `bash deploy.sh install --chain /secure/fullchain.pem --key /secure/server.key --roots /secure/ca.crt`。PEM 链按叶证书、中间证书排序。私钥必须为无口令 PEM 文件。
- 证书签发容器断网。签发目录仅初始化时写入，签发时只读。入口容器只读挂载服务器证书和私钥。独立核对指纹后把 ca.crt 纳入客户端信任，不分发 CA 私钥。签发端与部署端分离时，可只安全转交证书版本目录或使用 IMPORT。
- 登录页和匿名 API 均通过 HTTPS 探测后才提交 current。工具容器不挂 Docker 套接字。探测容器只读挂载公开记录及 CA 公共证书，Linux 使用宿主网络，Docker Desktop 访问 127.0.0.1 时通过 host.docker.internal 连接，仍核对站点证书、Host 和 Origin。

## 分步操作

如果需要提前分发根证书，可在首次安装前分步执行。保留上文环境变量。

```bash
web() { bash deploy.sh "$@"; }
web init-ca
web issue --days 90
```

记录 issue 返回的版本号为 CERT_VERSION。使用 IMPORT 时改为 `web import --chain /secure/fullchain.pem --key /secure/server.key --roots /secure/ca.crt`。

```bash
web check-cert --cert "${CERT_VERSION:?}" --min-days 14
args=(--cert "$CERT_VERSION")
web plan "${args[@]}"
```

plan 校验制品、证书并在 `state/releases/<编号>` 写候选编排、Nginx 配置及可选 Nacos 快照。它仅运行临时工具，不切换站点或改动远端。原入口未变时无需 Nacos 文件。首次注册或更换地址时，由后端管理员提供原 in-bff-apps.yml 的本地副本作为 NACOS_SOURCE，生成候选文件可用 `web nacos --nacos "$NACOS_SOURCE" --output /secure/new-in-bff-apps.yml`，输出必须是新文件。

核对两个 origin 含外部非默认端口、require-https、权限域、OAuth 客户端、回调与 Auth 注册。工具保留原 OAuth 值，现场需确认可用。按既有流程备份、发布给 Gateway 和 BFF 并协调重启，保留 PreserveHostHeader。网络策略与客户端根信任就绪后执行下列命令。

```bash
web apply "${args[@]}"
web status
web verify --min-days 14
```

apply 重新核验输入并生成本次部署记录。离线先核对 TAR 和镜像身份再导入，Compose 禁止隐式拉取。在线只按固定摘要拉取。两端均通过 HTTPS、证书指纹、登录页内容与携带对应入口 Origin 且无 Cookie 的 `GET /api/bff/auth/me` 检查（预期 401 JSON，403 时核对入口注册与请求头）后更新 current。浏览器访问 `https://192.168.10.20:18443/login/` 和 `https://192.168.10.20:19443/login/`。继续用真实账号验登录、退出、组织切换、权限隔离及 OSS 上传，确认后端验收记录。探测不证明业务登录成功。

## 升级、换证、回退

本节 `web` 为上文定义的 `bash deploy.sh` 简写。更换制品后，先重新设置核准的摘要和站点变量。保留旧镜像和状态。站点锁 `.deploy-lock` 覆盖整个操作，遇到意外断电时先核实没有进行中的发布，并核对实际容器与 current 后再处理残留锁。

- 快捷换证使用当前包执行 `web renew --days 90`，复用原 CA。IMPORT 则给 renew 传入新的 --chain、--key 和 --roots。换证失败时保留旧部署记录。旧版站点首次迁移请先使用新包 apply。
- 同站点、同架构、同入口和 h2 策略下允许单端制品更新，沿用另一端已验镜像。更换制品时切换到新包目录，按上文重新验包，沿用原站点配置和状态目录。未换证时可直接执行 `web plan` 和 `web apply`。更改入口地址或 h2 策略需双端制品。仅调整端口、上游或证书时可复用双端制品，变更 origin 须同步后端。切换入口模式使用独立项目和状态，先规划流量切换。
- 续签用已有 CA 再执行 issue，或导入新证书。重新运行 check-cert、plan 和 apply，使用新证书版本号。私钥只挂载给入口 Nginx。部署可短暂中断。`web verify --min-days 14` 可作为到期巡检。
- `web rollback` 恢复上次通过检查的镜像、编排和证书。启动或探测失败时工具尝试自动恢复，首次失败撤下本项目。历史 h2 策略不符合当前输入时禁止降级，需要重新打包。历史证书过期须先换证。手动保留并协调恢复对应的 Nacos、后端和外部配置。回退前确认旧镜像仍可用。备份 state 时须保护私钥和历史记录。
- 仅在确认要停用且项目独占时，从 status 确认 project 和 id，再执行 `docker compose --env-file /dev/null -p <项目名> -f <state>/releases/<id>/compose.json down`。不自动删除镜像、证书和部署历史。

## 已有 HTTPS 边缘

以下替换 ingress 块。每次只选一种入口。站点对应模式需与打包时一致。省略所有证书操作和 --cert。外层必须限制上游来源，保留外部 Host 和端口，覆盖 X-Forwarded-Proto 为 https，转发完整路径、查询参数和 /api/。本机探测要能解析域名并信任边缘证书。自定义 CA 可设置指向公开根证书文件的 SSL_CERT_FILE。

```yaml
ingress:
  mode: NGINX_PROXY
  addressType: DOMAIN
  platform: { host: platform.example.com }
  tenant: { host: admin.example.com }
  tls: { mode: PROXY_CERT, certName: example.com }
```

`docker.proxyNetwork` 填已有代理网络。两端自动注入 VIRTUAL_HOST、VIRTUAL_PORT=3000，不公布明文端口。PROXY_CERT 可按端或共用 certName，省略时由代理按域名匹配。要申请证书时使用 `tls: { mode: ACME, hostVariable: LETSENCRYPT_HOST }` 或将 hostVariable 设为 ACME_HOST，按现场 companion 支持的名称选择。须预先配置相应代理、证书存储和验证通道。纯内网无签发服务时选择 PRIVATE_CA 或 IMPORT。

```yaml
ingress:
  mode: EXTERNAL
  addressType: DOMAIN
  bind: 127.0.0.1
  platform: { host: platform.example.com, bindPort: 31001 }
  tenant: { host: admin.example.com, bindPort: 31002 }
  tls: { mode: EXTERNAL }
```

上例供本机边缘分流至两个回环端口。共用私网时去掉 bindPort，边缘通过 Docker 网络访问两端的 3000，确保 DNS 别名唯一。工具不接管客户代理、私钥或续期任务。

## Swarm

在管理节点对 plan、apply、status、verify、rollback 加 `--swarm`。业务及代理网络须为加密 overlay。入口使用 host 发布和单 worker 副本，不配置 bind 或 bindPort，防火墙仅放行受控节点的 HTTPS。配置与证书通过 Docker configs 和 secrets 交接。离线需预先在全部候选 worker 校验并载入完全相同的 TAR 和标签，在线需各节点有仓库访问权限。部署后核对任务节点、镜像身份、密钥权限、容灾及回退。Compose 本机验证不覆盖这些集群条件。
