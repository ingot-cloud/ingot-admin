# 文件策略既有契约

来源见后端 [FC1 平台治理](../../../../../ingot/specs/changes/archive/2026/20261216-framework-file-center/API.md) 和 [文件中心基线](../../../../../ingot/specs/current/framework/file-center/SPEC.md)。沿用既有契约。

平台经同源 GET `/api/file/v1/platform/policies` 和 `/api/file/v1/platform/policies/{id}` 查询列表与详情。沿用策略读取权限及响应信封。策略的 `trashDays` 是移入回收站后的保留天数，`orphanDays` 是解除引用后的宽限天数。编辑要求会话和服务端 `operations` 均包含 `iam-platform:file-policy:update`。

POST `/api/file/v1/platform/policies/{id}/preview` 仅检查影响，发送 expectedVersion 和策略增量。返回 previewId、expiresAt、affectedFiles、affectedShares、conflicts。PATCH `/api/file/v1/platform/policies/{id}` 使用同一增量、previewId、reason 和原有幂等机制。版本或影响变化按 409 处理，未决操作按原操作号核对，不重放写入。

策略的 maxBytes 为正整数字节，不能超过详情中的 limits.maxBytes。显示单位、快捷值和输入文本不进入请求。
