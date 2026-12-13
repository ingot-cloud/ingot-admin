# 同源会话、组织切换和错误处理

- 租户与平台的 [登录页](../../../../specs/current/ingot-login/password-login/spec.md) 各自使用当前 origin 的 BFF。宿主装配 auth-plugin 和 admin-core，auth-core 接收注入的传输实例。浏览器不保存 AT、RT 或 sid，不读取 HttpOnly Cookie。业务页不自建登录或挑战宿主。
- 按[会话上下文](../../../../specs/current/security/session-context/spec.md)在请求创建时同步固定身份纪元、contextVersion 和暂停状态。异步准备完成、重试前及响应归一化前核对。旧成功、旧 401 和迟到重试按取消处理，不能修改新会话。
- 仅[租户宿主](../../../../apps/admin/src/plugins.ts)提供组织切换入口，[平台宿主](../../../../apps/admin-platform/src/plugins.ts)不启用。[组织切换](../../../../specs/current/org/organization-switch/spec.md)时暂停原页面，确认实际身份后清理旧权限、Query、组件草稿及选择器快照，按新身份 bootstrap 和导航。切换或退出结果未知时核对原事务，不重复业务写入。跨标签通知只传非敏感线索。

## 失败分支

按 [admin-core 失败处理](../../../../packages/admin-core/src/net/failure.ts)交给对应宿主处理，silent 不绕过身份校验。

| 信号 | 处理 |
| --- | --- |
| HTTP 401、S0401、invalid_token | 先排除旧身份。登录页与 BFF 认证接口由认证流处理。租户业务请求结合待处理事务和 me 重验，平台业务走平台退出流程 |
| BFF_CONTEXT_CHANGED | 核对实际 Cookie 身份，停止旧请求，不重放写入 |
| 403 或字段/对象范围拒绝 | 处理权限提示并按框架刷新能力。强制改密走受限流程，不递归请求 |
| 503 或授权快照不可用 | 显示暂不可用，按框架暂停受影响的操作，不推断会话过期或权限为空 |

回归整页刷新、并发初始化、平台退出、租户切换、旧响应、跨标签和迟到退出。对照受限改密、无权限页与登录页的实际请求次数和提示次数。
