# 安全中心 JWT 密钥管理

> 状态：completed

用户已单独确认本版前端草案，draft → approved → implementing。页面及测试已实现，转入 validating。

2026-12-15 · 20261215-security-jwt-key-lifecycle · 双仓全栈。输入来自本次对话和 ingot 同 ID 的 [接口原件](../../../../../../ingot/specs/changes/archive/2026/20261215-security-jwt-key-lifecycle/API.md)，不消费 inbox。仅平台侧 security 插件。依赖 Auth、IAM、网关及签发端，独立于其他在验 change。

[接口](API.md) · [需求](REQUIREMENTS.md) · [设计](DESIGN.md) · [任务](TASKS.md) · [验证](VALIDATION.md)

2026-12-15 用户明确确认两种执行方式及单密钥行为，按本次调整同步更新双仓规格，继续实施。普通部署默认直接执行，独立签批可配置，受管站点保留原保护。

## 归档结论

2026-12-15 用户确认本机功能验收通过，授权两仓本地提交并归档。本仓功能已提交到本地 `main`，提交为 `242de0b822`，对应[后端变更](../../../../../../ingot/specs/changes/archive/2026/20261215-security-jwt-key-lifecycle/README.md) `446c6361c0`。未推送或发布。

新增 [JWT 密钥管理基线](../../../../current/security/jwt-key-management/README.md)。根据用户反馈把同页列表拆为两个页签，直接执行增加确认文字并区分待补钥和待签批。保留旧服务的只读和签批兼容行为，补齐平台内置帮助。

[本机验收证据](./VALIDATION.md)与[发布专项](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#jwt-key-lifecycle)分别记录。实际环境的写入、独立签批投递、跨节点与外部缓存确认及正式性能仍待验。
