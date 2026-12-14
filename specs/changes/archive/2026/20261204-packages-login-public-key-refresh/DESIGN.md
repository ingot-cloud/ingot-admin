# 设计

在 `packages/auth-core/src/api.ts` 的密码登录请求上显式声明需要新公钥。由 `packages/admin-core/src/net/interceptor/request/envelope.ts` 在创建该次加密上下文前，通过当前应用的 KeyStore 从网络取活跃公钥。沿用现有公钥查询，避免公钥请求再次进入加密流程。保留现有请求顺序、身份校验和提交合并。

核对 `packages/shared/src/crypto/key-store.ts` 的并发读取。刷新期间旧读取不得覆盖刷新结果，本次登录必须使用本次刷新得到的密钥。若身份已变化则终止旧提交。仅处理本应用的公钥，不清理其他浏览器数据，不记录密码、请求体或密钥。

## h2 接入与挑战

原选项 `crypto.refreshPublicKey` 在 h2 中改为 `crypto.refreshKeyset`。登录调用 `KeyStore.refresh()`，获取并验签清单，检查最低世代与已接受世代。412 挑战通过且身份未变时，挑战处理器沿用登录事务和刷新选项，丢弃旧加密上下文。请求拦截器再次获取清单，用新的内容密钥、nonce、时间戳和 IV 封装口令。

请求准备失败时保留静默反馈、取消与身份检查，由登录页统一提示。响应无法认证时只允许确认结果，不自动重发写请求。响应认证成功后再处理业务码、HTTP 状态与轮换提示。

## 宪章符合性

两个宿主复用 auth-core、admin-core 与 shared，无跨插件依赖。沿用原接口和挑战宿主。验收使用隔离测试账号，不采集日常登录内容。
