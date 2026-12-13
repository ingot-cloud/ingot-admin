---
name: in-api
description: 编写或审查 ingot-admin 的业务 API、TanStack Query、局部更新、图片上传、h2 传输、同源登录、租户切换和错误处理时使用。
---

# 管理台 API 与会话

对照本次接口副本、后端真实契约和所属宿主，确认路径、权限域、缺省与清空、分页、时间、加密和失败语义。业务插件从 `@ingot/admin-core` 具名导入 request，不新建客户端。

| 任务 | 必读参考 |
| --- | --- |
| 接口定义、请求类型、PATCH、上传与错误提示 | [API 约定](references/api-conventions.md) |
| 列表、关联、详情、缓存与失效 | [Query](references/query.md) |
| 标记请求、主动登录、挑战、密钥刷新 | [h2 传输](references/transport-crypto.md) |
| 401、403、503、上下文冲突、组织切换与注销 | [会话上下文](references/session-context.md) |

按[网络指南](../../../docs/network.md)保持分层。验证目标插件或包，涉及公共协议时同时检查 admin-core、auth-core、shared 及受影响宿主。涉及 `@ingot/shared` 时单独运行 `pnpm --filter @ingot/shared test:unit`。
