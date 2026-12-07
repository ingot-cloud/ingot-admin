# 既有接口契约

同源 `GET /api/bff/auth/me` 返回当前 Cookie 的 `appId`、`domain` 和公开的 `contextVersion`。两个宿主均从该响应取得来源版本。显式 `DELETE /api/bff/auth/logout` 的 CSRF 和来源版本由既有认证客户端发送；BFF 对来源冲突返回 409。租户业务请求继续携带组织上下文版本。
