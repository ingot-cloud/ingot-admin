# 传输加密（h2）

业务接口在 HTTPS 之上再做一次整体加密。能力在 `@ingot/shared/crypto`，管理台和同源登录共用 `admin-core` 的 axios 拦截器。调用方只声明要加密，不再选择字段或 `data_only`。网络分层见 [network.md](./network.md)。

## 调用

```ts
// 两个方向都加密
request.post(url, body, { crypto: {} });

// 登录：加密密码之前必须重新拉取清单，缓存不能顶上
request.post(url, body, { crypto: { refreshKeyset: true } });
```

`crypto` 出现就表示请求和响应都加密。准备失败（安全上下文不可用、清单验签失败）时请求不会发出。

## 线格式

- 非 GET 请求和所有加密响应的正文是 `IV(12) ‖ ciphertext ‖ tag(16)`，`Content-Type` 为 `application/vnd.ingot.crypto`。
- 标记 GET 无正文，保留原始查询串。空明文的 IV 和认证标签合计 28 字节，编码为 38 个无填充 Base64url 字符，放入唯一的 `In-Crypto-Tag`。可以省略 Content-Type，AAD 仍绑定固定媒体类型。其他方法禁止携带该头。
- 通用请求头包括`In-Crypto-Md=h2`、`In-Crypto-Kv`（kid）、`In-Crypto-Sk`（包裹后的 CEK，base64url）、`In-Crypto-No`（16 字节 base64url）、`In-Crypto-Ts`（unix 毫秒，十进制，无前导零）。
- 不发送 `In-Crypto-Al` 或 `In-Crypto-En`。收到这两项视为认证失败。
- base64url 严格无填充，拒绝 `+`、`/`、`=` 和空白。
- 响应头 `In-Crypto-Kv` 是本次请求的 kid。`In-Crypto-Nh` 只在解密成功后作为轮换提示，不触发写请求重发。

## 请求上下文

AAD 布局字节是 `0x02`。绑定协议 `h2`、套件、kid、包裹后的 CEK、nonce、时间戳、方法、网关路径、原始查询串，以及按固定顺序写入的 `content-type`（必须是 `application/vnd.ingot.crypto`）和 `in-bff-context-version`（没有则为空）。

不绑定 `Authorization`、`Cookie`、`Tenant`。路径是浏览器路径去掉前端 `/api` 前缀后的网关路径。查询串是原始字节，不含 `?`。每个字段是 uint16 大端长度加字节。

内容密钥由 HKDF 导出。salt 是 32 个零字节，IKM 是原始 CEK，info 含布局、`h2`、套件、kid、nonce 和方向（`req` 或 `resp`）。请求和响应的密钥不同。

响应 AAD 绑定请求上下文的套件摘要、三位状态码、响应里看到的 kid，以及 `In-Crypto-Nh`（没有则为空）。客户端用实际看到的状态码、kid 和提示重算 AAD。

## 套件

| 套件 | 包裹 | 内容加密 |
|------|------|----------|
| `RSA_AES256GCM` | RSA-OAEP SHA-256，2048 位，256 字节 | AES-256-GCM，CEK 32 字节，HKDF-SHA256 |
| `SM2_SM4GCM` | SM2 C1C3C2，113 字节 `04‖X‖Y‖C3‖C2` | SM4-GCM，CEK 16 字节，IV 12，tag 16，HKDF-SM3 |

国密实现只在选中 `SM2_SM4GCM` 时 `import("sm-crypto-v2")`。RSA 路径不加载它。

### 切换套件与验证

平台端和租户端共用同一套逻辑。后端为目标套件配置新 `kid`，发布更高世代的已签清单。`KeyStore` 验签后按唯一活动 `kid` 选择套件。业务调用继续使用原来的 `crypto` 配置，无需设置算法请求头。只要内置信任根和最低世代要求不变，两端切换套件都无需重新构建。若要调整内置根或最低世代，按下节重新构建。

在两端分别主动登录，核对本次获取并验签的清单中 `activeKid` 对应的 `suite`，以及登录请求的 `In-Crypto-Kv` 是否等于该 `activeKid`。确认响应能通过认证并解密。`In-Crypto-Md=h2` 只表示协议版本。已登录页面可能暂用缓存的旧清单，收到通过认证的换钥提示后会刷新清单，不会因此重发写请求。

## 清单

`GET /api/crypto/public-keys` 返回 `application/jose` 原文，是一条紧凑 JWS，或两条用一个 `\n` 连起来的紧凑 JWS。不是 `R<>`。

JWS 头必须恰好是 `{"alg":"ES256","typ":"ingot-keyset"}`。双签的 payload 字节必须相同，只内置旧根的过渡版验证旧根的签名，同时内置新旧根的版本要求两份签名分别由不同的可信根验证。

清单要求：`version` 为 1，`purpose` 为 `transport-crypto`，`audience` 为 `shared`，`generation` 为正安全整数，时间窗有效，恰好一把 `active`，套件和 `keyFormat` 匹配。

`KeyStore` 是唯一加载入口。记住最高世代。更低世代拒绝。相同世代必须是同一份 payload 字节。根必须来自独立核对的公开材料，不能从待验证的网络响应获取。SPKI DER 从标准 Base64 转为无填充 Base64url。

- 本机 DEV 先按[开发入口说明](./getting-started.md#4-启动后台与登录)执行后端的 `dev_file.py trust`。两个 Vite 开发服务器仅在启动时加载本机 `h2-public.txt`。HTTPS 站点证书用于浏览器连接，h2 根用于验签，两者须分别核对。
- TEST、PROD 交付构建通过 `INGOT_WEB_H2` 注入目标站点的已核对公开材料。格式为 `ingot-h2-v1:<test 或 prod>:<最低世代>:<根公钥>`，换根重叠期用冒号追加同环境第二根。单根过渡版只放旧根。构建拒绝 DEV 标记。未注入时 `packages/shared/src/crypto/trust.ts` 中的三组示例公钥和最低世代 1 仅适用于示例，不能用于交付。重新构建两套管理台并验证其他环境及低世代清单被拒。

密码登录每次加密提交前调用一次 `refresh()`，获取并验签清单。无挑战时调用一次。用户通过 412 挑战且身份未变时，沿用原事务，再调用一次 `refresh()` 后重新封装。任何一次刷新失败都停止提交，不回退到缓存。普通调用超过 12 小时先刷新，刷新失败时未过期缓存仍可用于已登录请求。

## 失败

- 认证前的明文，包括看起来像成功的业务码，都是结果未知。不把该错误码当成功，也不读业务数据。
- 解密失败同样是结果未知。解密成功后的业务码保持原样。
- GET 在 kid 不被接受时可以刷新清单并重发一次。POST、PUT、PATCH、DELETE 不自动重发。
- 挑战通过后的重发生成新的 nonce，不把明文或上一份密文再提交一次。

安全上下文不可用时直接失败，不发出业务正文。随机数只用 `crypto.getRandomValues`。
