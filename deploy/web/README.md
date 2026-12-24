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
- 启用 FC1 时，先确认 File 和私有存储所在网络可达，按 File 配置预建私有桶，入口与私有代理之间使用双向 TLS。浏览器只访问同站文件路径。不要给浏览器配置存储地址或公开桶。
- 使用 IAM 部门工作簿时，还需按对应环境的 `in-service-iam.yml` 预建私有桶 `DOWNLOAD_BUCKET`（默认 `ingot-download`），供 IAM 保存导入文件和错误报告。只建 File 私有桶（默认 `ingot-private`）会导致部门导入失败。两处均不开放匿名读写。
- 同一浏览器先登录平台端，再登录租户端，检查两边受保护接口、组织切换和图片刷新回显。退出一端并刷新两端，确认另一端仍可访问自己的业务数据，最后退出另一端。

### 文件中心联合交付

普通同源模板默认关闭文件路径。启用 FC1 应交付同版 Web 包与后端完整编排，使用联合包时从 frontend/ 执行以下步骤。先核对后端全量包的 services/FILE-CENTER.md，按包内审计模式核对服务和数据库（OFF、LOCAL 为七服务五库，CENTRAL 为八服务六库），确认文件来源和两站登录就绪。仅有 dist 和 proxy/ 时不能直接启用文件入口。源码说明见[后端部署手册](../../../ingot/deploy/services/FILE-CENTER.md)。

1. 按上面的验包步骤核对 web.json 与完整目录。nginx/ 下的 file.h1.conf、file-entry.js、file.locations.conf、edge.inc、file.private.conf.template 及 tools/ 下两份脚本一起校验。不要在包内修改模板或写入证书。
2. 在有 Python 3.10+ 和 PyYAML 的受控准备机生成私有代理配置，交由私有代理管理员安装。目标机的 deploy.sh 无需 Python。下例在 Web 包根目录执行，使用 HTTPS 存储。将 minio、端口和副本数换成与 File 及后端清单一致的值，输出到包外新文件。

```sh
umask 077
python3 -B nginx/tools/render_file_pool.py minio 9000 --replicas 2 > /secure/fc1-private.conf
```

3. 将生成文件只加载一次到私有 Nginx 的 http 层。按下方「文件流量隔离」配置双向证书、proof.inc 和内网访问控制。核验私有代理证书的名称 fc1-private、File 证书的名称 ingot-file，以及内网存储的证书与签名地址。先运行 `nginx -t`，确认所有副本的 5544 和 5545 都能按用途接收请求。
4. 在站点状态目录的 fc1/ 放置 ca.crt、client.crt、client.key，限制私钥权限为 0600，文件与目录不可使用符号链接。在 frontend.yaml 的现有 nginx 节点下添加 fileCenter，保留原有大小和超时设置。示例中的 file-edge 必须从最外层入口可达，不能填业务 Gateway。

```yaml
nginx:
  fileCenter:
    version: FC1
    host: file-edge
    port: 9443
```

5. 按本站部署模式执行检查、计划、切换和验证。确保两站的浏览器协议终止层加载 njs 和同一套文件准入配置。验证同源 /api/file/v1/ 和 /files/、登录与退出、头像替换、跨组织拒绝、本人导出、分片中断恢复、分享撤销及匿名入口不记路径。写入遇挑战时检查 Gateway 和 File 的挑战范围，验码并确认后同一操作只提交一次，取消不改变分片或额度。
6. 故障时先停新增和匿名入口，核对未决操作并撤销需要失效的分享。排空后配套恢复两宿主、入口、后端及配置。暂停入口不会永久撤销链接。参见[平台操作帮助](../../apps/admin-platform/src/help/articles/platform-file-center.md)及[发布待验](../../specs/changes/active/20261222-common-file-release-acceptance/TASKS.md)。

### FC1 下载容量

站点仅在配置 `nginx.fileCenter` 后启用文件路由。先在受控内网配置 `file.private.conf.template` 的上游、证书与密钥，私有模板在 Nginx 的 http 层只加载一次。配套发布外层 `file.h1.conf`、`file.locations.conf` 和私有模板，检查配置并做并发联验后再开放下载。外层按规范化路径重建下载分类，只在内部读请求中传给私有入口。分类只用于限流。任一层缺失可能使下载限额失效。

- 私有入口仅对已取得内部读凭证的 GET 下载（含 Range）设置启动速率和并发上限。HEAD、预览、批量缩略图、上传和普通业务不占下载名额。等待仍计入一次性凭证的有效期，过期必须重新授权。
- 单个 Nginx 实例的所有站点和 worker 共享 5 路名额，每秒启动 2 路，最多额外排队 4 路，五路同起的计划等待上限约 2 秒。超限返回 429，接口为 FileThrottled，页面提示稍后重试，Retry-After 为 3 秒。调整时兼顾凭证期限、并发和客户端超时。
- 对象回源及发送均按每请求 8 MiB/s 限速，允许短时突发。私有回源使用有界内存缓冲，不写代理临时文件。外层读取不缓冲。5 路持续下载的名义正文预算约 40 MiB/s，预览、其他流量、双向传输和协议开销另计。多实例会叠加，仍需为业务网络留出余量并按实际带宽做入口隔离。此配置不限制进入网关的授权请求总量。
- 验收时保持五路大文件下载，检查超限、匿名访问、导航、头像显示和普通业务。取消后再做 Range 读取，核对重试提示及恢复。不能通过开放直链回退。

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

### 文件流量隔离

启用文件中心时，外层须有 ngx_http_js_module 和 js_access，按 Nginx 1.30 Alpine 与配套 njs 验证。发布包携带 file-entry.js，站点生成器随主配置挂入最外层。私有入口模板的 @FILE_CONTROL@ 和 @FILE_DATA@ 分别指向 File 内网控制和数据监听。入口与私有代理、私有代理与 File 均需双向认证。私有代理使用 server.crt、server.key 对外层提供服务，使用 private.crt、private.key 作为访问 File 的客户端，使用 ca.crt 校验服务证书。证书名按模板固定。proof.inc 只由目标环境提供，设置 X-FC-Edge。禁止将密钥打入镜像。多副本按总体配额规划。失败时仅返回统一错误，禁止回退业务 Gateway。

文件控制请求和传输鉴权均经文件池。原件仍由内部许可驱动代理回源，浏览器不接触存储域名。入口、存储、文件服务和业务服务需要独立预留计算与网络容量。对照压测同时核对业务 Gateway、File、Auth、IAM 的计数，不能只检查业务池的文件路由计数为零。

启用 P4 前同步更新后端、外层 njs、文件路由和私有代理模板，再更新平台页。保留配额写入与撤销所需的操作号和带双引号的 If-Match。对分片路径按单片 8 MiB 核对代理、预检、超时和后端暂存容量，保持普通单流限制。分享路径只允许匿名 GET，禁记含凭据的请求地址、请求头、错误与追踪内容。上游负载均衡及监控也须检查脱敏，禁止把分享路径重定向或交给前端路由。回退时先停签发和匿名读取，核对原单并撤销有效链接，关闭入口本身不会永久撤销凭据。

私有入口六个频率与连接共享区各预留 256 KiB，兼容 16 KiB 内存页。共享区大小不改变每秒请求数、并发数或按用户核验的规则。

文件入口建议与业务入口分进程部署。外层的 fc1_private 上游使用 HTTP/1.1 长连接和双向 TLS，证书校验与每请求的在线核验相互独立。每个 worker 的 keepalive 是空闲连接上限，实际并发仍由文件传输规则约束。流式读取关闭代理缓存，读缓冲 32 KiB。私有代理回源的上游若使用连接池，应与业务上游分开并限制空闲连接数。证书轮换和撤销时及时排空旧连接。核对文件网关和文件专用 Auth、IAM 的请求数，并对 File 自有库及对象存储单独保留算力、连接和带宽预算。

### 旧 FC1 独立实例池（历史环境）

仅复核旧环境时使用。新部署按上方「文件中心联合交付」和下方的副本清单执行。与后端 `file_pool.py` 生成的 Compose 共网时，使用 `python3 deploy/web/tools/render_file_pool.py minio 9000 --private-http` 生成私有 http 层配置。示例限于隔离内网的 HTTP MinIO，HTTPS 存储省略开关。主机、端口和协议必须与 File 签名使用的存储端点一致。模板固定指向 ingot-file:5544 和 ingot-file:5545。挂载证书、受控 proof.inc，运行 nginx -t。站点 fileCenter 指向此私有代理的 9443，禁止复用业务入口。先上线独立池，再配置私有代理，最后启用外层路由。用独立站点验证停止文件 Gateway 后受保护请求失败、业务仍正常且业务池文件路由增量为零。回滚先撤回文件路由，不回退到业务 Gateway。

### 隔离头像验收

在前端仓库执行 `node scripts/build-file-center-fixture.mjs`，将输出的临时目录只挂到隔离站点 https://127.0.0.1:19504。它在租户宿主中单独挂载真实 InAvatar 和请求作用域，保留正式列表分页。禁止作为生产制品发布。准备仅当前用户可读的临时登录资料与 200 个不同成员的引用、版本、头像摘要和首像素映射。使用真实 IAM 与同源站点。

```sh
FC3_GRID=1 FC3_VERIFY_LOGOUT=1 FC2_RESOURCES=1 \
  FC2_LOGIN_FILE="$LOGIN" FC2_AVATARS="$AVATARS" \
  node scripts/verify-file-center-iam.mjs https://127.0.0.1:19504 2
```

先验证成员列表，再分别挂载 50、51、100、200 张，逐批核对引用、版本、状态、SHA-256 和浏览器解码像素。卸载后所有新增 blob URL 须回收。最后退出并重放旧请求。删除临时站点和身份材料。性能组另行登录，测量期间不运行此脚本。

### 第三阶段 CPU 隔离复验

在后端单机独立池的同一 Linux 调度域内，部署者将私有 mTLS 代理和专用平台验收站点放入文件 CPU 集合，将租户同源站点放入业务集合。示例分别为 Docker 的 `--cpuset-cpus 4,5,6` 和 `--cpuset-cpus 0,1,2`。仅用于双站点隔离实验。平台正式站点若也承载普通业务，仍按业务入口规划。一个进程承载两个站点时不能声称站点进程已分离。Nginx 配置、跨域约束、内部签名、登录态和文件路由不随 CPU 分区变化。

1. 对照后端 `tools/file-center/isolation.py` 的角色表，在宿主机核对代理、站点、服务、数据库、存储与施压进程实际 CPU。检查每个站点的 TLS 与私有入口的 mTLS，浏览器请求仍走同源路径。
2. 先执行头像网格、退出重放、跨域拒绝及平台操作，随后固定登录身份和文件数据。不要在性能窗内操作页面、重新登录或构建资源。浏览器单页显示耗时与压测业务 P95 分开报告。
3. 在主序列及复测的起止点各保留资源证据，按后端验收程序核对两套分位和鉴权次数。现场上线仍须核实共享入口的连接、带宽、内存和独立池故障处理。

#### 慢头像与同源连接

先在内网文件池更新 file.private.conf.template，再一起更新外层 file.h1.conf、file.locations.conf 和两个宿主。代理检查和正常批次必须同时覆盖授权请求及一次性传输，实际响应为 multipart。无响应时缩略图专用代理的连接超时为 500 ms，读写空闲超时各 2 秒。传输中断不能复用已读的部分内容。其他文件传输沿用原有配置。按需配套回退外层配置、私有模板和宿主，保持 mTLS 及文件池路由。

宿主批次自排队起有 2500 ms 预算。支持 Web Locks 时同一浏览器同源标签页共享两个缩略图名额。浏览器禁用或缺少该 API 时不能依赖跨页协调。上线检查终端到最外层入口的实际协商协议。HTTP/1.1 下多个标签页的大文件传输或直接发起的并发请求仍可能耗尽同源连接，服务端超时不能保证业务请求始终能发出。用实际成员页和原始请求分别核验。

### HTTP/1.1 文件并发保护

启用 FC1 时，站点生成器会在最外层 Nginx 的 http 内加载一次 `file.h1.conf`，在两个 server 内各加载 `file.locations.conf`。自行配置入口时先部署私有文件代理，再一起加载 njs 模块、file-entry.js 和这两个外层配置，检查 `nginx -t` 并重新加载。回滚时也要成对处理。只在实际协商浏览器协议的入口配置，避免把代理到上游的 HTTP/1.1 误作浏览器协议。优先保留 HTTP/2。

所有端口统一经过一个终止浏览器协议的 Nginx 准入点。生成器在 `file.h1.conf` 中把经校验的 authority 映射到平台或租户。手工配套时在 `# FC1_SITE_APPS` 位置填入相同映射。未知站点只能进入保守分组，业务端仍须核验 Host。外部反向代理部署须将同一规则放在真实协议终止处，内部代理看到的协议和地址不能代表浏览器。

- H1 按方法与路径计入长请求，缺少 Fetch Metadata、独立导航仍受限，HEAD、业务与公开图片单列。当前站点存在对应的 HTTPS 会话 Cookie 且指纹为 64 位小写十六进制时按设备分组，否则按来源 IP 和限长 UA 分组。缺少可用 UA 时按站点和 IP 合并。仅使用可信对端地址。共享区内的随机密钥用于 HMAC 摘要，不记录原始凭据、指纹或 UA。分组不授予访问权。
- 同组头像最多四批，含单流 PUT、预览、下载合计五路。宿主另保留跨标签两批调度。H2 合计最多 16 路，全部协议合计最多 32 路。这些值是当前模板的上限。内部读取每路最高 8 MiB/s，完整上下行和业务带宽预留仍须核对目标环境。超额返回 429 和 Retry-After 3，接口为 FileThrottled，独立导航为受控 HTML。上游拒绝继续保留自己的 Retry-After。
- 当前共享区跨同一 Nginx 的 worker 和监听器。多个独立实例各自计数会放大额度，未配置统一准入前不可按该方式扩容。切换时先排空旧入口。保持文件上游 mTLS、独立许可和无自动重试。
- 使用本机 Docker、Chrome、Node 和带 njs 的 nginx:stable-alpine 镜像，运行 `node scripts/verify-file-capacity.mjs`。测试使用临时证书和本机慢上游，通过 host.docker.internal 访问本机回环。另运行 `python3 deploy/web/tests/verify_preflight.py` 核对 PUT 拒绝时数据上游没有收到请求。

### 文件副本与回退

后端 file_topology.py 的 standard、enhanced、independent 使用相同的站点入口。按已核验清单的 fileReplicas 传入 --replicas 1 或 --replicas 2。以下命令仅在源码仓库根执行，使用私有 HTTPS 存储。解包后改用上方 nginx/tools/ 中的脚本。

```sh
python3 deploy/web/tools/render_file_pool.py minio 9000 --replicas 2
```

同一个私有代理按 5544、5545 分配控制与数据请求。两个上游名为 ingot-file 和 ingot-file-2，证书均须匹配 ingot-file。禁止按副本复制私有代理的下载额度。最外层在同一个准入点终止两站点浏览器协议，按路径转发，独立部署时文件流直达文件网络。检查实际终止层、双域名或同 IP 双端口映射、证书、限流和超时后再切换。扩容须先分配共享资源预算并验证新副本冷读。缩容先移出上游并排空。轮换或回退先暂停新文件请求，核实旧许可、审计和未决写入，再成套恢复两宿主、入口和后端。未通过时保持关闭。

**故障转移边界。** 控制与数据上游分别通过 Nginx 的 zone 跨 worker 共享被动失败状态。首个失败和冷却期结束后的探测仍可能返回 503。代理只为新请求避开失联地址，已发出的请求不自动重放。预览在开流前遇到 502 / 504 返回 503 FileUnavailable，独立导航显示同状态安全错误页。流已开始则按中断处理。上传先查原单，租约内保留 429。禁止为恢复可用性手动清槽。切换期间分别核对两站授权、拒绝、字节、许可证及绑定回执。恢复两个上游后检查两者实际承接的控制和传输请求。

双副本的 IAM、Member 发件箱还会访问 ingot-file-2。后端需先通过双主机名证书和就绪检查。若重建容器导致地址变化，须重新核对私网 DNS 和实际解析结果，按部署流程重载并复验。单副本无备用地址。

用本机合成账号复核四页头像时，指定受限文件 FC1_LOGIN_FILE，并运行以下命令。先准备 200 个有独立头像的可见成员。脚本会实际登录和退出，避免与同账号压测同时执行。

```sh
FC1_AVATAR_PAGES=4 FC1_DUAL_SITE=1 node scripts/verify-file-entry.mjs
```

四页逐页核对 50 个真实引用、列表请求、批次、响应和页面摘要、首末图计时以及旧页 URL 回收。默认仍只验一页。实际站点与可控慢上游测试分别记录。
