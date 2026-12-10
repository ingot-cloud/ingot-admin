# 平台和租户登录使用当前公钥

> 状态：validating

2026-12-04，本机重新准备独立 DEV 后，用户报告平台登录提示「内容密钥解包失败」。两次环境使用了同一版本名和不同公钥。当前服务与两端代理下发一致。使用前端 KeyStore 和两套合成密钥，复现了同一标签页刷新后继续使用旧公钥的问题。独立空缓存和显式刷新均正常。未检查用户浏览器的实际缓存。

输入来自本次故障反馈，无 inbox 文件。涉及[密码登录](../../../current/ingot-login/password-login/spec.md)和[网络请求](../../../current/packages/network-query/spec.md)。用户确认无痕登录成功，2026-12-04 明确要求每次主动登录重新获取公钥并提供友好提示。据此批准实施，范围包含失败文案和两端回归。

见[需求](./REQUIREMENTS.md)、[设计](./DESIGN.md)、[接口边界](./API.md)和[任务](./TASKS.md)。

## 验证进度

2026-12-04 按用户确认先登记 approved，再进入 implementing。实现和自动验证完成，进入 validating。详见[验证记录](./VALIDATION.md)。实际账号验收通过后再同步 current 并归档。
