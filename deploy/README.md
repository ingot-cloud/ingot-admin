# 平台与租户前端容器交付

启用文件中心时，请连同后端完整编排交付同版 Web 包，按[文件中心联合交付](./web/README.md#文件中心联合交付)生成私有代理、配置双站入口并核对回退。默认不开放文件路由。

首装建议一次打两端。一个站点一份仓外 `frontend.yaml`，由发布机和目标机各自保管。只把运行所需的公开配置交给前端。私有 CA、服务器私钥、Docker 登录凭据、业务密钥均不放入工作树、构建参数、镜像或 GitLab 制品。

## 内网快速打包

准备 Node 22.17 至 22.x、pnpm 10.12.4、Docker Buildx 和 tar。先从 [test 样例](./profiles/test.example.yaml) 复制出 `../ingot-env/test/frontend.yaml`，填实际 IP、两个不同端口、目标架构与后端 Docker 网络。将核验过的 `frontend-trust.json` 放在旁边。文件名可改，路径相对配置文件。

```bash
pnpm install --frozen-lockfile
pnpm web:check --profile test
pnpm pack:test --output output/releases/site-test-01
```

`pack` 和 `push` 生成可独立交接的前端目录。平台与租户共用 `deploy.sh` 和 `ingot-web-tools` 镜像，另含 `README.md`、`frontend.example.yaml`、`web.json`、Nginx 模板、静态文件与镜像。把完整目录交给目标机，另从可信渠道交接发布日志里的 `deploy.sh` 和 `web.json` 两个 SHA-256。`SHA256SUMS` 仅用于传输检查。无需拉取后端仓库、运行 Gradle 或预装后端脚本。

## 只部署前端

1. 目标机只需 Docker、Docker Compose v2 或更新版本和 Linux 自带的 Bash、SHA-256 等基础命令。按[站点操作手册](./web/README.md)验包并准备依赖。手册也会复制到包内根目录。准备独立的配置、h2 公开策略与状态目录。
2. 首装使用双端包。STANDALONE 支持初始化私有 CA、签发或导入证书，首次 `install` 可自动创建 CA 和站点证书。网关须能通过所选 Docker 网络访问。首次部署或变更访问地址时由后端管理员同步 Gateway、BFF 的入口注册。已有入口的日常升级无需重新发布后端。
3. 已有双端基线时可只更新一端。从新包目录执行以下命令，保留原站点配置与状态。`INGOT_WEB_SHA256` 为当前包核准的 web.json 摘要，须先按手册验证 deploy.sh。

```bash
export INGOT_WEB_SHA256="${WEB_SHA256:?}"
site=/etc/ingot-web/test/frontend.yaml
state=/srv/ingot-web/test
bash deploy.sh plan --config "$site" --state "$state"
bash deploy.sh apply --config "$site" --state "$state"
bash deploy.sh verify --config "$site" --state "$state"
```

使用源码工作区也能执行 `pnpm web:ops <操作>` 或 `pnpm web:deploy --bundle <包目录> --sha256 <核准摘要> --config <站点配置> --state <状态目录>`。源码入口需用 `--bundle` 指定制品目录，并提供清单摘要。前者支持 issue、import、status、verify、rollback 等操作。开发者可用 `pnpm test:release` 回归打包逻辑。`pnpm test:web-ops` 是可选的开发机单元测试，依赖 deploy/web/tools/requirements.txt，部署不执行它。

## 离线目标机与联合交付

`pnpm pack:test` 默认生成包含镜像 TAR 的完整目录，目标机可离线首装。平台、租户和入口容器使用 Nginx，运维工具镜像负责生成证书、渲染编排及验证。安装前无需在目标机安装 Python 或下载依赖。首次安装执行 `bash deploy.sh install`，日常换证使用 `bash deploy.sh renew`。详见[站点操作手册](./web/README.md)。

`--offline` 控制构建机也断网。联网构建默认从固定版本的 Alpine 构建工具运行环境。构建机无法联网时，提前准备目标架构的运行环境和 Nginx 基础镜像、pnpm 缓存与构建依赖。可在联网准备机执行以下命令，把结果通过 docker save 和 docker load 转交离线构建机，或用 `build.toolsBaseImage` / `INGOT_WEB_RUNTIME` 指向已预载的内网镜像。自定义基础镜像需包含同等的 Python、PyYAML、cryptography 和 CA 公共证书依赖。运行环境按架构分别准备。

```bash
arch=amd64
docker buildx build --platform "linux/$arch" --target runtime --load \
  -t "ingot-web-runtime:1-$arch" - < deploy/web/Dockerfile
docker pull --platform "linux/$arch" nginx:1.30-alpine
# 离线构建机准备好上述镜像后
pnpm pack:test --arch "$arch" --offline
```

可选联合交付时将完整目录及清单摘要交给后端，Gradle 组装到 `frontend/`。联合包使用 `frontend/deploy.sh`，后端根目录的同名脚本仅管理后端。新交付的 web.json 为第 3 版，旧包使用原配工具，升级保留站点配置和部署状态。

h2 策略示例中占位符须换成站点实际的标准 Base64 P-256 SPKI 公钥。可以在换根重叠期按指定顺序提供两把。最低世代与目标后端已确认的安全下限一致。TLS 换证不需要重编，h2 根或下限变化要重建双端。

```json
{"environment":"test","minimumGeneration":1,"roots":["<站点 h2 根公钥>"]}
```

## 选择环境和命令

| 场景 | 命令 |
| --- | --- |
| TEST / PROD 快捷导出 | `pnpm pack:test` 或 `pnpm pack:prod` |
| 客户站点 | `pnpm web:pack --profile customer-a --env prod --config /srv/customer-a/frontend.yaml` |
| 查看构建参数，不构建 | `pnpm web:pack --profile test --dry-run` |
| 只生成 dist 和模板 | `pnpm web:build --profile prod` |
| 本地构建镜像，不导出 | `pnpm web:docker --profile test` |
| 已有双端基线，只更新租户 | `pnpm pack:test --app tenant --version 1.0.1` |
| 显式推送到已登录仓库 | `pnpm push:prod` 或 `pnpm web:push --profile test` |
| 缓存齐全时断网构建 | `pnpm pack:test --offline` |

- 日常用 pnpm script，自动化也能直接运行 `node scripts/release/cli.mjs pack --profile test`。`apps/*/build-web.sh` 转交单端 pack。只有 pack 和 push 产生可交付镜像清单。push 仍保留 TAR 供 Gradle 校验，ONLINE 组装通过后去掉 TAR，目标按固定摘要拉取。只构建和导出不会推送或部署。
- 缺省查找 `$INGOT_ENV_ROOT/<test|prod>/frontend.yaml` 或 `$INGOT_ENV_ROOT/<profile>/<test|prod>/frontend.yaml`，根目录默认 `../ingot-env`。`--config` 或 `INGOT_WEB_CONFIG` 可指定文件。站点名称和环境必须与文件及 CI 一致。[prod 样例](./profiles/prod.example.yaml) 使用 nginx-proxy，[客户样例](./profiles/customer-a.example.yaml) 使用外部边缘。各环境均可自行选择三种入口。
- `test` 和 `prod` 分别使用 Vite `.env.test` 和 `.env.production`，发布构建只注入本站公开信任策略。平台与租户分别对应 `--app platform`、`--app tenant`，默认 `all`。`--arch amd64|arm64` 可覆盖构建目标，部署配置的 `build.platform` 必须与之匹配。跨架构 RUN 需要对应构建器或模拟器。离线时先用 `docker image inspect --platform linux/amd64 <基础镜像>` 核对目标架构是否已缓存，按需替换为 linux/arm64。输出按站点、环境、版本、架构和构建标识分目录，拒绝覆盖。
- 现场配置替代复制多份 `proxy.conf`。`gateway.host/port`、`nginx.clientMaxBodySize`、`nginx.proxyConnectTimeout`、`nginx.proxyReadTimeout` 和入口配置在部署时渲染，超时单位为秒。已打包的模板随清单校验。旧 Dockerfile、proxy.conf 和[静态站点方式](./same-origin/README.md)保留。无参数 `run-web.sh` 仍走旧镜像路径，带参数默认使用本仓部署工具执行 apply。
- 离线目标可以使用包内工具，无需 Node 或镜像仓库。断网构建机提前准备本架构的 pnpm store、编译依赖和基础镜像，使用本地 Docker 构建器，先执行 `pnpm install --offline --frozen-lockfile`。`--offline` 校验本地镜像，使用离线安装并禁止推送。内网源使用机器的 .npmrc 和 `build.baseImage`，推荐按摘要固定。物理隔离仍由构建机网络控制。

## STANDALONE 联调

- 保持平台和租户的完整 HTTPS 地址与 Gateway、BFF 中注册的 origin 一致，非默认端口也要保留。切换后用同一个浏览器分别登录两端，验证退出其中一端后另一端仍能刷新业务数据。
- 登录正常但头像上传或回显失败时，核对资源桶（默认 `ingot-assets`）及后端生成的签名 URL。请确保 IAM、Member 和浏览器都能访问并信任该 HTTPS 地址。配置与换证步骤见[站点操作手册](./web/README.md)。

## GitLab

根流水线由 check、release、可选 deploy 组成，每个作业使用干净工作区。合并请求与推送运行本地检查，Web/API 触发发布。准备标记为 ingot-check、ingot-build 及 ingot-test 或 ingot-prod 的对应 Runner。PROD 仅限受保护引用，在受控 Runner 上挂载只读站点和策略，仓库登录由 Runner 管理。

| 变量 | 用途 |
| --- | --- |
| `INGOT_ENV`、`INGOT_PROFILE`、`INGOT_WEB_CONFIG` | test/prod、可选客户名、配置路径 |
| `INGOT_APP`、`INGOT_PLATFORM`、`INGOT_VERSION` | 应用、单架构、版本 |
| `INGOT_INGRESS_MODE` | 设置时必须与文件一致 |
| `INGOT_ACTION` | build、package（默认）、publish、deliver |
| `INGOT_MODE` | deliver 可选 OFFLINE（默认）或 ONLINE，REUSE 由后端处理 |
| `INGOT_BUILD_OFFLINE=true` | 使用缓存，禁止推送 |
| `INGOT_WEB_RUNTIME` | 可选的运维基础镜像，断网构建时应预先导入 |

制品保留七天。生产和跨机部署沿用现场审批流程。仅在 TEST 显式设置 `INGOT_ENABLE_DEPLOY=true`、`INGOT_TARGET` 和 deliver 时提供手工作业。为目标机 Runner 准备 ingot-deploy、ingot-test 和 ingot-目标名标签，按受保护环境控制执行权限。Runner 直接使用本仓库 `deploy/web/deploy.sh`，准备 Docker 和 Docker Compose，在 `/etc/ingot-web/test/<目标名>` 配置 frontend.yaml、state 和独立核准的 approved.sha256。首次独立入口需先签发或导入并指定 `INGOT_CERT_VERSION`。流水线不自动签发、不上传私钥、不修改远端 Nacos。
