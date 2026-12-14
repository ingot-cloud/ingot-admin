# 网络请求与服务端状态规格

本文记录已验收的请求与缓存行为。设计细节见归档
[20260903-packages-network-query-modernization](../../../changes/archive/2026/20260903-packages-network-query-modernization/DESIGN.md)
与
[20260904-packages-net-interceptor-extension](../../../changes/archive/2026/20260904-packages-net-interceptor-extension/DESIGN.md)。
标记请求遵循 [h2 接口约定](../../../changes/archive/2026/20261211-packages-transport-crypto-h2/API.md)。工程说明见 [docs/network.md](../../../../docs/network.md)。

## 概述

共享 HTTP Client 只做传输、归一化、错误分类、取消与可组合拦截器。TanStack Query 管理 admin 的服务端读取状态；admin-core 统一处理会话、412 挑战和 h2，auth-core 复用宿主注入的 Http。页面 API 保持具名 `XxxAPI` 与 `Promise<R<T>>`。管理台 App 只能通过 `bootstrapAdminApp({ net.interceptors })` 追加拦截器，并用 `AdminNetInterceptorOrder` 相对官方槽位插队。

## 范围

### In Scope

- `@ingot/http-client`、admin-core 适配器和同源登录调用方
- 拦截器工厂、`InterceptorOrder` / `AdminNetInterceptorOrder`、App 追加拦截器
- QueryClient 默认策略、Query Key、敏感指纹、`useServerPaging`、`queryAdminData`
- 官方插件列表/详情/树/选项（含手机号用户列表）
- 容器 Nginx `upstream` keepalive、`nginx -t`、去掉未监听的 `EXPOSE 443`
- 协议边界：浏览器 HTTP/2 vs 容器到 gateway 的 HTTP/1.1

### Out of Scope

- 后端业务码、服务端加密实现和挑战策略
- 在应用容器终止公网 TLS 或启用明文 h2c
- 全局 6 请求并发队列
- Query 持久化、离线 Mutation、SSR
- 把登录、PKCE、412、密码提交、上传下载改成 Query
- 插件级全局拦截器；替换、关闭或重排 Header / Envelope / Challenge；覆盖 failure hooks
- 给 auth 再做一套 `bootstrapAdminApp` 式扩展

## 用户场景

### 场景 1：读取并复用列表或详情

- **角色**：管理后台用户
- **前置条件**：已登录 admin
- **步骤**：进入列表或详情、翻页、返回已访问页面
- **预期结果**：同一 Query Key 并发只打一次网；30 秒内新鲜缓存可复用；首次加载与后台刷新可区分（表格 `:loading` 用 `fetching`）

### 场景 2：编辑后列表更新

- **角色**：具备写权限的管理员
- **步骤**：在抽屉或行内提交创建、修改、删除或状态切换
- **预期结果**：写请求不自动重试；成功后按 Key 失效相关列表/详情并重拉；失败只提示一次

### 场景 3：改筛选或离开页面

- **角色**：管理后台用户
- **步骤**：输入筛选但不点搜索；或在请求未完成时换页/卸载
- **预期结果**：输入变化不立刻请求；无参搜索提交条件并回第一页；旧请求随 AbortSignal 取消且不弹取消错误

### 场景 4：公网与容器协议

- **角色**：部署人员
- **步骤**：浏览器访问公网 HTTPS；容器反代 `/api/` 到 gateway
- **预期结果**：HTTP/2 由外层 TLS 代理协商；容器 `listen 3000` 明文 HTTP/1.1，到 gateway 复用 keepalive

### 场景 5：HTTP/1.1 客户环境

- **角色**：只能使用 HTTP/1.1 的用户
- **步骤**：页面同时发出超过浏览器可即时发送数量的独立请求
- **预期结果**：浏览器排队后请求仍全部完成；前端不因协议探测或全局信号量死锁

### 场景 6：App 追加请求头

- **角色**：独立管理台 App 作者
- **入口**：`bootstrapAdminApp({ net.interceptors })`
- **步骤**：注册 `order: AdminNetInterceptorOrder.request.header + 2` 的请求拦截器，写入自定义头
- **预期结果**：请求在 Header 之后、Envelope 之前带上该头；不能关闭信封或鉴权提示

### 场景 7：含手机号的用户列表

- **角色**：管理后台用户
- **入口**：会员用户列表、平台管理员用户列表
- **步骤**：用不同手机号搜索
- **预期结果**：两次结果互不串缓存；Query Key 无明文手机号；筛选/翻页与其它列表一样用 `useServerPaging`

### 场景 8：静默请求

- **角色**：插件 / core 适配器作者
- **步骤**：公钥拉取、挑战校验等需要自行处理失败的请求
- **预期结果**：只传 `feedback: "silent"`；不再存在 `manualProcessingFailure`

### 场景 9：提交受保护的业务操作

用户修改口令、创建或重置账号、清除应用、创建租户成员或转交所有者时，页面一次提交完整的业务对象。网络层先准备加密材料，失败时不发出业务正文。只有通过响应认证才展示业务结果或初始密码。收到无法认证的响应时提示结果未知，不自动再次提交。

## 功能需求

### REQ-001：HTTP Client 分层

共享 HTTP Client SHALL 不依赖 Vue、Pinia 或 Element Plus。业务插件从 `@ingot/admin-core` 具名导入 request。API 末参可选 `RequestOptions`（仅 `signal`、`feedback`、`progress`）。`PreFilter` / `PostFilter` 使用 `order: number`，`rejected` 可选。请求与响应都是 order 越小越先执行。官方槽位由 `InterceptorOrder` / `AdminNetInterceptorOrder` 导出。

**验收标准：**

- [x] 包名为 `@ingot/http-client`
- [x] 业务失败归一化为 `ApiError`；取消错误不弹全局提示
- [x] 不存在 `manualProcessingFailure` / `manualProcessingAbort`；静默只用 `feedback: "silent"`
- [x] 可从 `@ingot/admin-core` 导入 `defineRequestInterceptor` / `defineResponseInterceptor` / `AdminNetInterceptorOrder`

### REQ-002：Query 职责与缓存

Query SHALL 只缓存 `R<T>.data`，驻留内存。默认 `staleTime` 30 秒、`gcTime` 10 分钟、不随窗口聚焦刷新、重连后刷新过期查询。引用数据可覆盖为 5 分钟；会话等实时数据为 0。`snapshotQueryParams` SHALL 剥掉明文敏感字段，并对剥掉的值写入不可逆短指纹 `_sensitive`。

**验收标准：**

- [x] Key 用 `createResourceQueryKeys` 按域和资源区分列表、详情，按场景追加范围、目标和经 `snapshotQueryParams` 处理的参数
- [x] Token、密码、手机号不以明文进 Key；同非敏感条件 + 不同 phone → Key 不同
- [x] Query 请求使用 `silentQueryRequest`（`feedback/progress: "silent"`）
- [x] 命令式读缓存使用 `queryAdminData`（`QueryClient.query`），不用已废弃的 `fetchQuery`
- [x] 登出先取消 Query 再 `clear` 缓存

### REQ-003：分页与写操作

列表 SHALL 使用 `useServerPaging`：维护编辑中 `condition` 与已提交条件；`search()` / 无参 `fetchData()` 提交并回第一页；翻页保留上一页 `placeholderData`。写成功后 `invalidateQueries`，不只依赖再点搜索。含手机号的用户列表同样走 Query 分页。

**验收标准：**

- [x] 表格 `:loading` 使用 `fetching`
- [x] Mutation 默认不重试；`useMutation` 才 silent，由 MutationCache 提示
- [x] 命令式 CUD（非 Mutation）保持全局 feedback
- [x] member / platform 用户列表已迁 `useServerPaging`；写成功后按 Query Key 失效
- [x] `usePaging` / `transform*` / `useConfirm*` 公共导出已删除

### REQ-004：协议与并发

HTTP/2 SHALL 配在浏览器连接的 TLS 终止点。应用容器 `proxy.conf` 使用 `upstream ingot_gateway { keepalive 32; }`，`/api/` 保持 HTTP/1.1、空 Connection 与路径改写。SHALL NOT 在全局 net 硬编码 6 连接上限。

**验收标准：**

- [x] admin / auth / create-app 模板 Dockerfile 不 `EXPOSE 443`，构建执行 `nginx -t`
- [x] 无全局请求信号量
- [x] 公网是否已协商 `h2` 由外层代理环境保证，不作为仓库内门禁

### REQ-005：迁移边界

登录、PKCE、412 挑战执行、密码提交、上传下载保持命令式。仅转发 API 的 Pinia Store 已移除；客户端 UI 状态留在页面。

**验收标准：**

- [x] 官方插件可读列表/树/选项已迁 Query（含用户列表 phone）
- [x] `useConfirm*` 业务调用已清零
- [x] `pnpm check` 通过

### REQ-006：App 只能追加拦截器

`InNetConfig` SHALL 接受 `interceptors.request` / `interceptors.response`。`Http.configure` 重建 client（core + App concat，同 order 时 core 在前），并重新绑定 412 重试。App SHALL NOT 替换 Header / Envelope / Challenge，SHALL NOT 覆盖 failure hooks。官方插件 SHALL NOT 注册全局拦截器。

**验收标准：**

- [x] `bootstrapAdminApp({ net.interceptors })` 可追加请求/响应拦截器
- [x] 业务插件使用 `import { request } from "@ingot/admin-core"`
- [x] 相对官方槽位用 `AdminNetInterceptorOrder` 插队，不写死魔法数字

### REQ-007：h2 双向整包认证加密

- 仅在可用 WebCrypto 的安全上下文发起标记请求。共享包从 KeyStore 取得已验签的活动公钥，按需加载国密实现。密钥清单来自同源 `GET /api/crypto/public-keys`。缓存与网络都要核验内置根、有效期、受众及世代。拒绝低于构建下限、低于已接受世代或同世代内容变化的清单。
- 普通调用的清单缓存超过 12 小时先刷新，刷新失败时仅可沿用仍有效的缓存。换根双签的两份内容必须逐字节相同，单根过渡版本验证内置根，双根版本要求两把不同的内置根分别验签。
- [密码登录](../../ingot-login/password-login/spec.md#登录与长期停留)每次加密提交前都从网络获取并验签一次清单。无挑战时取一次。通过一次 412 挑战后重新封装时再取一次。任何一次刷新失败都停止当次提交，不回退到缓存或明文。
- 标记请求对完整业务对象和响应使用 h2。网关路径去掉同源 `/api` 前缀，原始查询串保留顺序和编码。标记 GET 不发送正文，空明文的 IV 与标签经无填充 Base64url 编码后放入唯一的 `In-Crypto-Tag`。其他方法只发送二进制信封，不带该头。
- 用原请求密钥认证响应及状态码后再解析业务对象。合法的换钥提示触发清单刷新，不重新提交已发出的写请求。GET 仅在 kid 不被接受时可刷新并重新封装一次。身份变化后取消旧请求。412 挑战通过后从原始业务数据重新生成密钥、nonce、时间戳和 IV。

## 非功能需求

- Query 重试最多 1 次，且仅网络 / 超时 / 502–504
- NProgress 只计前台请求，静默 Query 不参与
- HTTP 401、S0401 和 invalid_token 不受 silent 抑制。旧身份响应在错误钩子前按取消丢弃，登录页与 BFF 认证接口由认证流处理。当前租户业务请求先结合待处理组织事务核对实际 me，失效后清理并进入表单，保留安全深链。平台业务请求走平台退出流程。
- 签退后不复用旧身份请求。挑战、轮换和结果未知的处理遵守 REQ-007。
- `@tanstack/vue-query` 锁定 catalog `5.102.2`
- 网络分层与 order 表以 [docs/network.md](../../../../docs/network.md) 为准

## 依赖与约束

- 页面不得直接依赖 `@ingot/http-client` 的 UI 无关细节以外的适配逻辑
- 嵌套 Key 不得调用不存在的 `resourceKeys.trees()` / `searches()`
- 扩展拦截器只在 App composition root，不在官方插件
- 公网 HTTP/2 配置在仓库外

## 验收标准

- [x] 两个管理台与同源登录复用宿主配置的 HTTP Client
- [x] 具名 `XxxAPI` 与 `Promise<R<T>>` 保持不变
- [x] 官方插件服务端读取走 Query；敏感字段以指纹进 Key
- [x] App 只能追加拦截器；官方 order 可引用
- [x] 容器 Nginx keepalive 与协议边界已写入部署文档
- [x] `docs/network.md` 覆盖 http-client 与 admin-core net

身份请求在公共HTTP调用时通过可选onRequestCreated同步钩子捕获纪元/contextVersion及暂停状态，不能等异步拦截器开始时才读新身份。准备后及响应规范化前再核对，旧成功/401/重试不能影响新身份；租户业务缺版本或版本不匹配由网关拒绝，不重放写操作。重验/退出清Query与旧UI，bootstrap与导航后恢复页面；公开登录页不随KeepAlive身份key重建。通用包不依赖业务身份，宿主规则见[会话上下文](../../security/session-context/spec.md)。
