# 既有文件接口

沿用 [FC1 接口副本](../../archive/2026/20261216-common-file-center/API.md) 和后端 FileManagementWrites、FileReads。浏览器前缀为 `/api/file/v1`。

- POST `/platform/files/{id}/actions` 带 Idempotency-Key、action、reason、expectedVersion 和 expectedPolicyVersion。DISABLE 和 ENABLE 对应 file-object 的 disable 和 enable 权限。核对响应的 fileId 及 status（DISABLED 或 ACTIVE）。
- GET `/operations/{requestId}` 按当前会话和原操作号查单，COMMITTED 回执可以省略原结果。原状态和身份校验不变。
- POST `/thumbnails/batch` 按 refIds 和 size 批量取回，沿用来源鉴权、内容版本和不可用项占位。目录文件编号不能替代引用编号。无新增接口、持久化或权限要求。
