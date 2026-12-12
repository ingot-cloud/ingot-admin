# 接口：传输加密 h2

## 来源

- 原始文件：无 inbox 文件。
- 后端仓库：`ingot/specs/changes/archive/2026/20261211-security-transport-crypto-h2/PROTOCOL.md` 是字节契约的唯一来源。这里只记录浏览器要调用和要遵守的部分。两边不一致时以后端协议为准，并先改正本副本。

## 服务与约定

- **服务**：BFF、IAM、Member 上标了加密注解的接口，以及 BFF 上的公钥清单。
- **Base Path**：浏览器请求仍以 `/api` 开头。签名用的路径去掉这个前缀。例如浏览器请求 `/api/iam/v1/me/password`，上下文里的路径是 `/iam/v1/me/password`。
- **鉴权**：与各自业务接口相同。清单端点匿名。加密上下文不包含 `Authorization`、`Cookie` 和 `Tenant`。
- **响应包装**：解密成功后，明文仍是统一的 `R<T>`。清单端点不使用 `R<>`，正文是紧凑 JWS。认证通过前的失败也是明文，但浏览器不把其中的 `code` 当成业务结果。

## 权限码

没有新的权限码。加密是传输行为，不改变接口权限。

## 接口列表

### 1. `GET /api/crypto/public-keys`

**权限**：匿名。

**说明**：读取公钥清单。浏览器把响应原文交给 KeyStore 验签，不按 `R<>` 解析。

**请求参数**：无。

**响应**：`Content-Type: application/jose`。一条紧凑 JWS，或用一个换行连接的两条。头必须是 `{"alg":"ES256","typ":"ingot-keyset"}`。payload 字段、世代、有效期和密钥状态见后端协议第 11 节。

正常清单可单签。换根时双签的两行必须格式合法且 payload 逐字节相同。服务端、预检和同时内置新旧根的前端要求两份签名分别通过不同的可信根。只内置一把旧根的过渡前端必须验证其中一份，另一份不得由同一根重复签名，也不会成为新的信任来源。先发布支持此规则的单根版本，再启用双签。旧版本退出后切回新根单签。

### 2. 标记接口的请求和响应

**权限**：沿用各接口。

**说明**：这些调用都整体加密。非 GET 由浏览器把业务对象序列化成 UTF-8 JSON，加密成 `application/vnd.ingot.crypto` 二进制正文。响应先解密，再 `JSON.parse`。

| 浏览器路径 | 方法 | 改造前 | h2 |
|---|---|---|---|
| `/api/bff/auth/platform/login` | POST | 整体加密请求，并强制刷新公钥 | 请求和响应都加密，强制刷新清单 |
| `/api/bff/auth/tenant/login` | POST | 同上 | 同上 |
| `/api/iam/v1/me/password` | PUT | 整体加密请求 | 两个方向都加密 |
| `/api/iam/v1/platform/accounts` | POST | 响应 `data_only` | 两个方向都加密 |
| `/api/iam/v1/platform/accounts/{id}/reset-password` | POST | 响应 `data_only` | 两个方向都加密 |
| `/api/iam/v1/platform/applications/{id}/purge` | POST | 请求字段 `secret` | 整个请求体加密 |
| `/api/iam/v1/tenant/members` | POST | 响应 `data_only` | 两个方向都加密 |
| `/api/iam/v1/tenant/settings/owner-transfer` | POST | 请求字段 `secret` | 整个请求体加密，包含 `newOwnerMemberId` |
| `/api/member/v1/app/user` | GET | 管理台仓库没有这个调用点。共享包已覆盖 | 空明文信封仅放入 `In-Crypto-Tag`，响应整体解密 |

通用请求头保留 `In-Crypto-Md`、`In-Crypto-Kv`、`In-Crypto-Sk`、`In-Crypto-No`、`In-Crypto-Ts`。`Md` 的值是 `h2`。不发送 `In-Crypto-Al` 和 `In-Crypto-En`。

标记 GET 保留方法和原始查询串。加密空明文得到 IV(12) || 标签(16)，用无填充规范 Base64url 编码为 38 个字符，仅放入唯一的 `In-Crypto-Tag` 请求头。GET 不发送正文，允许省略 Content-Type。缺头、重复、长度或编码异常、同时带正文均在占用 nonce 前拒绝。非 GET 禁用该头，仍发送二进制正文。响应格式和 AAD 不变。

## 浏览器必须遵守的结果

- 响应没有合法的 `h2` 认证标签时，结果未知。写请求不自动重试。
- 只有 GET 可以在 `kid` 不被接受时重新取清单并自动重发一次。
- 解密成功后才读取 `In-Crypto-Nh`。提示不触发写请求重发。
- 412 挑战成功后的重发是一次新请求：新的 CEK、nonce、时间和 IV，不复用上一份明文报文。
