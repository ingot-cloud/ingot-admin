# 网络请求与服务端状态

## 概述

admin 与 auth 共用无 UI 的 `@ingot/http-client` 做传输与错误归一化。管理台用 TanStack Vue Query 管理列表、详情、树和选项；页面仍导出具名 `XxxAPI`。App 只能通过 `net.interceptors` 追加拦截器，并用 `AdminNetInterceptorOrder` 相对官方槽位插队。公网 HTTP/2 在外层 TLS 终止代理；应用容器 Nginx 对 gateway 使用 HTTP/1.1 keepalive。

## 相关源码

- [packages/http-client](../../../../packages/http-client)
- [packages/admin-core/src/net](../../../../packages/admin-core/src/net)
- [packages/admin-core/src/query](../../../../packages/admin-core/src/query)
- [packages/auth-core/src/api.ts](../../../../packages/auth-core/src/api.ts)
- [apps/admin/proxy.conf](../../../../apps/admin/proxy.conf)
- [apps/admin-platform/proxy.conf](../../../../apps/admin-platform/proxy.conf)
- [docs/network.md](../../../../docs/network.md)
- [docs/composable-admin-runtime.md](../../../../docs/composable-admin-runtime.md)
- [docs/create-app.md](../../../../docs/create-app.md)
- [.agents/skills/in-api/references/api-conventions.md](../../../../.agents/skills/in-api/references/api-conventions.md)

## 对接接口

标记接口按 [h2 浏览器契约](../../../changes/archive/2026/20261211-packages-transport-crypto-h2/API.md) 执行。网络分层和拦截器扩展的设计与验收见归档
[20260903-packages-network-query-modernization](../../../changes/archive/2026/20260903-packages-network-query-modernization/)
与
[20260904-packages-net-interceptor-extension](../../../changes/archive/2026/20260904-packages-net-interceptor-extension/)。

## 变更记录

| 日期 | 变更 ID | 说明 |
|------|---------|------|
| 2026-09-04 | [20260903-packages-network-query-modernization](../../../changes/archive/2026/20260903-packages-network-query-modernization/) | 抽取 HTTP Client、引入 Vue Query、逐域迁移服务端状态、容器 keepalive |
| 2026-09-04 | [20260904-packages-net-interceptor-extension](../../../changes/archive/2026/20260904-packages-net-interceptor-extension/) | 拦截器工厂与 App 追加、`AdminNetInterceptorOrder`、删除旧请求选项与 `usePaging`、含手机号列表走 Query 指纹 |
| 2026-12-12 | [20261211-packages-transport-crypto-h2](../../../changes/archive/2026/20261211-packages-transport-crypto-h2/API.md) | 标记请求与响应整包认证加密，限定 GET 重试，写入结果未知时停止 |
| 2026-12-14 | [20261204-packages-login-public-key-refresh](../../../changes/archive/2026/20261204-packages-login-public-key-refresh/API.md) | 密码登录每次加密提交前刷新并验签清单，含 412 挑战通过后的重新提交 |
