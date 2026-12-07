# 平台后台刷新后的注销

> 状态：completed

本机 DEV 的 V06 验收发现，刷新平台租户列表后退出，首次请求与重试均返回 409，账本中的平台会话仍有效。用户已确认先修复此问题，再复验平台退出后的租户会话。

本变更落实[会话上下文基线](../../../../current/security/session-context/spec.md)。实施与验收见[任务](./TASKS.md)、[需求](./REQUIREMENTS.md)、[设计](./DESIGN.md)和[接口](./API.md)。
