# 任务：传输加密 h2

> `[P]` 表示可与其他 `[P]` 任务并行执行。

后端阶段划分见 `ingot/specs/changes/active/20261211-security-transport-crypto-h2/phases/DELIVERY.md`。前端任务对齐那些阶段，不另定一套退出条件。

## 准备

- [ ] 确认本 change README 状态为 `approved`，且后端变更也已 `approved`
- [ ] 阅读 [API.md](./API.md)、[REQUIREMENTS.md](./REQUIREMENTS.md) 和后端 `PROTOCOL.md`
- [ ] 阅读 [CONSTITUTION.md](../../../CONSTITUTION.md)
- [ ] 确认没有新页面，设计里的调用点仍然存在

## 实现

- [x] 任务 1：在共享包实现 `h2` 的上下文、HKDF、AEAD 和清单验签，并加载后端 T02 的向量。
- [x] [P] 任务 2：KeyStore 只接受验签后的清单，记住最高世代和构建内置的最低世代。删除 `Math.random` 与 `webcrypto-liner`。
- [x] 任务 3：网络拦截器按原始字节加密和解密。GET 因 `kid` 不被接受可重发一次；写请求进入结果未知，不自动重发。挑战重发生成新的 nonce。
- [x] [P] 任务 4：把 API.md 表格里的调用点改成整体加密。登录改为每次主动登录刷新清单。
- [x] 任务 5：活动套件是国密时才动态加载 `sm-crypto-v2`，并跑通国密向量。
- [x] [P] 任务 6：更新 `docs/envelope-crypto.md`、`docs/network.md` 和 `scripts/verify-same-origin-login-browser.mjs`。2026-12-11 脚本对生产构建和夹具 BFF 通过。页面时钟会快进一小时，清单有效期必须盖过这次快进。夹具忽略证书错误，不能代替真实链路。

## 验证

- [ ] REQUIREMENTS 的三个场景和 ADDED / MODIFIED / REMOVED 都有测试或浏览器记录。场景 1–3、A001、A002、M002 已有单测。M001 的平台登录和租户登录已由夹具浏览器记录覆盖。活动 `kid` 与 `In-Crypto-Kv` 在夹具里一致；响应提示下一把 `kid` 时仍按本次正文处理，这次没有走到。
- [x] 与后端使用同一批向量，RSA 和国密的正反例结果一致。2026-12-11 `vectors.test.ts` 通过。
- [ ] `pnpm build:packages` 已于 2026-12-11 通过。管理台至少完成一次平台登录、一次修改口令、一次带查询串的标记 GET，这三项仍未执行。
- [x] 非安全上下文下的加密调用失败，且没有发出业务正文。

## 2026-12-11 进度

实现任务 1–6 已完成。准备里的 `approved` 确认没有单独做，变更状态仍是 implementing。`pnpm build:packages` 已通过，同源登录夹具也已通过。验证还差真实链路上的登录、改口令和带查询串 GET，以及响应提示下一把 `kid` 的登录记录。收尾三项都在验收之后。

## 收尾

- [ ] 验收后更新 `current/packages/network-query/spec.md` 和 `current/ingot-login/password-login/spec.md` 里的加密行为。不把 API.md 整份合并进去。
- [ ] 在这两份 capability README 记录本变更 ID。
- [ ] README 状态改为 `completed`，将变更目录移至 `changes/archive/2026/20261211-packages-transport-crypto-h2/`。
