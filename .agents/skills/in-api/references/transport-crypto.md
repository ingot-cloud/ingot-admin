# h2 双向整包加密

先核对[调用规范](../../../../docs/envelope-crypto.md)和[网络基线](../../../../specs/current/packages/network-query/spec.md)。只对后端标记的端点启用。业务层提供完整对象，不手选字段、方向或绕过响应认证。上传下载和流式端点不加标记。

```ts
// 普通标记接口
request.post(url, body, { crypto: {} });

// auth-core 的 AuthApi.login 内部配置，保留 CSRF 和会话上下文
const config = {
  ...writeConfig(),
  crypto: { refreshKeyset: true },
} as const;
```

- [CryptoOption](../../../../packages/shared/src/crypto/types.ts) 由 admin-core 的[请求拦截器](../../../../packages/admin-core/src/net/interceptor/request/envelope.ts)消费。主动密码登录复用 [AuthApi.login](../../../../packages/auth-core/src/api.ts)，由它准备 CSRF 并通过注入的 http 发送 transactionId、username 和 password。每次主动登录都重新获取并验签清单，不能回退到缓存。上下文或清单准备失败不发业务正文。
- 按每次加密提交核对清单请求。无挑战时取一次，用户通过一次 412 挑战后沿用原事务再取一次。取消挑战不再提交。见[双端验收记录](../../../../specs/changes/archive/2026/20261204-packages-login-public-key-refresh/VALIDATION.md)。
- 标记 GET 无正文，保留原始查询串和唯一的 In-Crypto-Tag。查询串可见，禁止附带秘密。其余标记方法由框架封装二进制正文。
- 认证成功后再处理业务码和换钥提示。响应无法认证时显示结果未知，不自动重放写请求。仅 GET 的 kid 不被接受时可刷新并重新封装一次。412 通过后由统一挑战宿主在身份未变时重建请求。
- 验证清单失败、登录强制刷新、标记 GET 与写入、未认证响应、挑战和身份切换。协议或信任根调整联查两端部署及两套宿主，不能把网络响应当作信任根。
