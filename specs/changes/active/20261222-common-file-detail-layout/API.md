# 既有文件中心接口

沿用[文件中心接口副本](../../archive/2026/20261216-common-file-center/API.md)。浏览器以 `/api/file/v1/platform` 为前缀，GET `/files`、`/trash` 和 `/files/{id}` 读取列表与详情，缺少 filename 时仍展示「受限文件」。按权限和当前标签读取 `/files/{id}/references` 和 `/audits`，文件内操作记录固定携带 fileId。查询、游标、写入与错误处理不变。
