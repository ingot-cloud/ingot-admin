# 文件策略既有契约

来源见后端 [FC1 平台治理](../../../../../ingot/specs/changes/archive/2026/20261216-framework-file-center/API.md) 和 [文件中心基线](../../../../../ingot/specs/current/framework/file-center/SPEC.md)。本次只涉及展示。

平台经同源 GET `/api/file/v1/platform/policies` 和 `/api/file/v1/platform/policies/{id}` 查询列表与详情。沿用策略读取权限及响应信封。策略的 `trashDays` 是移入回收站后的保留天数，`orphanDays` 是解除引用后的宽限天数。编辑要求会话和服务端 `operations` 均包含 `iam-platform:file-policy:update`。不改变授权判定、错误处理、预览请求、版本或保存参数。
