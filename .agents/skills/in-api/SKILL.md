---
name: in-api
description: 实现或审查 ingot-admin 的 API 请求、Query 缓存、PATCH、上传、h2 与登录会话处理。
---

# 管理台 API 与会话

对照所属宿主、适用的 API 副本、后端契约和实际请求，核对路径、权限域、时间和失败语义。业务插件从 `@ingot/admin-core` 具名导入 `request`，不另建客户端。公共请求层改动查[网络指南](../../../docs/network.md)。

| 场景 | 参考与核对重点 |
| --- | --- |
| 业务请求、PATCH、图片上传、错误提示 | [API 约定](references/api-conventions.md)。检查实际 JSON，区分未编辑、显式清空、脱敏和换图凭证。 |
| 列表、关联、详情、树、缓存与失效 | [Query](references/query.md)。核对身份、查询条件与键的隔离，验证分页、取消和写后失效。 |
| h2 标记端点、主动登录、挑战和密钥刷新 | [h2 传输](references/transport-crypto.md)。仅对后端标记的端点启用，核对方法和失败重试边界。 |
| 同源登录、组织切换、注销、401／403／503 | [会话上下文](references/session-context.md)。区分旧响应、权限拒绝和服务不可用，结果未知不重放写入。 |

验证受影响的插件或包。公共协议变更同时检查 admin-core、auth-core、shared 及受影响宿主，按[验证与报告](../../../AGENTS.md#验证与报告)单跑 shared 测试。
