# JWT 密钥管理平台验证

2026-12-15 · 初版验证 · Node 22.21.0、pnpm 10.12.4、Chrome。后端同 ID 的[隔离验证](../../../../../../ingot/specs/changes/archive/2026/20261215-security-jwt-key-lifecycle/VALIDATION.md)独立记录。

## 结果

- `pnpm build:admin-platform` 和 `pnpm --filter @ingot/security-plugin type-check` 通过。首次并行构建和类型检查期间，共享包产物重建导致引用报错。完成构建后顺序复验通过。
- `pnpm --filter @ingot/security-plugin test:unit` 共 19 个文件、52 项通过。新增 9 项覆盖平台身份与权限变动、未受管只读、读取失败恢复、吊销确认、重复提交、冲突、原单查询、多张未知结果和异步身份切换。
- 插件和新增浏览器测试的 lint 通过。`pnpm lint:check` 全仓 0 错误、121 项既有警告，本次文件无警告。`pnpm check:boundaries` 和 `pnpm check:docs` 通过。
- 在平台正式构建的预览服务上用 Playwright 和本机 Chrome 执行 [JWT 页面测试](../../../../../apps/admin-platform/e2e/jwt-key-management.spec.ts)，3 项通过。使用模拟同源接口，未操作业务会话或真实密钥。可在已有浏览器依赖的环境执行 `pnpm --filter @ingot/admin-platform-app exec playwright test e2e/jwt-key-management.spec.ts --project=chromium`。
- 桌面亮色、深色和 390 × 844 窄屏检查通过。确认历史密钥吊销提示、取消、Esc、低权限隐藏按钮、紧急吊销确认、待签批和本站已执行文案。修复窄屏表格截断后复查，窄屏按单列展示并随页面滚动。

## 契约核对

后端原件与前端副本内容一致。平台宿主通过现有 security 插件把 `security.jwt.keys` 注册为页面，IAM 菜单路径为 `/security/jwt-keys`。租户宿主未装配该插件。浏览器实测使用 `/api/auth/platform/jwt-keys` 前缀，POST 携带本源 Origin，独立签批模式的普通轮换省略确认字段。紧急吊销请求断线且首次查询返回 404 时，页面保留原编号，两次 GET 使用相同的 requestId，全程仅一次 POST。

## 本机 DEV 联调

2026-12-15 配合[后端本机迁移](../../../../../../ingot/specs/changes/archive/2026/20261215-security-jwt-key-lifecycle/VALIDATION.md#本机-dev-联调)重启平台 Vite。实测 `/security/jwt-keys` 返回平台宿主页面，安全插件已包含 JWT 页面模块。平台同源 CSRF 初始化返回 200，未登录会话和 `/api/auth/platform/jwt-keys` 查询返回 401。当时个人 DEV 未接入独立签发端，初版只读。后续以直接执行复验为准。未提交真实轮换或吊销申请。

## 页签复验

2026-12-15 用户反馈换钥入口不清楚、两个列表需要分开。已在登录后的本机 DEV 平台核验实际密钥记录、未受管提示、置灰的主动轮换和紧急吊销操作、如何更换密钥对话框、最近申请空态及返回密钥版本。只查看数据，没有提交真实申请。

使用 Node 22.17.0 和 pnpm 10.12.4。安全插件类型检查、52 项单测、改动文件的 ESLint 和 Prettier、平台宿主构建、依赖边界和文档检查均通过。以正式构建和本机 Chrome 运行 4 项 Playwright 模拟接口用例，覆盖方向键切换、切换不重复请求、刷新保留页签、无权限隐藏操作、未受管站点操作禁用及说明、提交后显示待处理数量和工单、窄屏深色下切换页签后保留原单查询。

## 直接执行与签批复验

2026-12-15 前后端接口原件和副本逐字一致。安全插件 57 项单测、类型检查、ESLint、Prettier、平台构建、依赖边界及文档检查通过。Chrome 在构建制品上模拟请求，6 项 Playwright 用例通过，涵盖单密钥轮换与紧急吊销直接执行、补钥待确认查原单、签批兼容、断线、权限、只读和窄屏。单测覆盖模式或身份切换、丢失写权限、未知及矛盾的模式组合、原状态与确认文字。

本机 DEV 登录后的真实平台清单为一条签名中记录。刷新后显示「直接执行」，主动轮换和紧急吊销均可打开，分别校验操作原因及“确认轮换”“确认吊销”，空表单提交禁用。均取消并保留密钥版本页签，没有真实写入。后端隔离库执行结果见[后端验证](../../../../../../ingot/specs/changes/archive/2026/20261215-security-jwt-key-lifecycle/VALIDATION.md#直接执行与签批复验)。

## 归档复核

2026-12-15 用户确认本机功能验收通过，并授权本地提交及归档。平台内置帮助新增[轮换或吊销 JWT 签名密钥](../../../../../apps/admin-platform/src/help/articles/platform-jwt-keys.md)，通过页面键关联，可检索紧急吊销。平台目录新增至 25 篇和 18 个绑定，原有 ID 与绑定保留。租户内容提供器拒绝读取平台文章。帮助中心独立跟踪的静态资源授权保持原状态。

平台与租户帮助各 2 项测试、安全插件 57 项测试、平台构建及类型检查、改动源码 ESLint、分层检查和 6 项 Chrome 模拟接口用例通过。两仓契约副本一致。核对 AGENTS、宪章、编码、UI、API 技能和示例，沿用既有权限、查询、页签及帮助内容约定，无需改公共规则或通用示例。

## 仍待验证

目标环境需先同步后端 IAM 增量、Auth、网关、签发端和平台制品，按需发布角色权限。再验证目标环境的真实 Cookie、网关转发、工单签批及全节点回执。实际站点部署、用户签收及性能均保留在[目标环境发布验收](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#jwt-key-lifecycle)。
