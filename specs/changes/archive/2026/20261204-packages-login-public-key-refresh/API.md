# 接口边界

沿用同源 `GET /api/crypto/public-keys` 和 `POST /api/bff/auth/platform/login`、`POST /api/bff/auth/tenant/login`。本变更只调整客户端刷新策略，不新增后端字段或错误码。

清单格式、验签及响应认证遵循 [h2 接口约定](../20261211-packages-transport-crypto-h2/API.md)。首次提交和 412 挑战通过后的重新提交各获取并验签一次清单，共用原登录事务。
