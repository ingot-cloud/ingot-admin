# 设计：传输加密 h2

## 技术方案

协议实现留在 `packages/shared` 的加密目录。`packages/admin-core` 的网络层负责在发送前加密、在读取业务 JSON 前解密，并持有 KeyStore。插件和 `auth-core` 只声明“这个调用要加密”，不再声明字段名或响应包装方式。

请求拦截器使用调用方已经序列化好的 UTF-8 字节。axios 不能在加密之后再把正文转成 JSON。响应拦截器以 `ArrayBuffer` 读取正文，认证通过后再解析。

KeyStore 是清单的唯一入口：

1. 用构建内置的 P-256 根公钥验证紧凑 JWS。头字段必须完全匹配，不接受 `jku` 或其他算法。
2. 检查受众 `shared`、用途、有效期和世代。通过后才把活动公钥导入 WebCrypto；国密套件则把未压缩公钥交给按需加载的 `sm-crypto-v2`。
3. 把通过验证的清单和最高世代放进本地存储。下次启动先走同一套验证。

随机数只来自 `crypto.getRandomValues`。安全上下文不可用时抛错。删除 `webcrypto-liner` 依赖和 `Math.random` 分支。

国密库使用动态 `import()`，放在共享包里。RSA 登录路径不触发这次加载。

## 对接映射

| 接口（见 API.md） | 前端 | 说明 |
|---|---|---|
| 公钥清单 | `packages/admin-core/src/net/crypto.ts` | 路径仍由这里发起。响应按原文验签，不再解析 `R<List>` |
| 登录 | `packages/auth-core/src/api.ts` | `refreshPublicKey` 改为刷新清单。请求标记不再带 `mode` |
| 当前口令 | `packages/admin-core/src/api/common/password.ts` | 只保留“需要加密” |
| 平台账号、清除应用 | `plugins/platform/src/api/iam/accounts.ts`、`catalog.ts` | 去掉 `data_only` 和字段列表 |
| 租户成员、转移所有者 | `plugins/org/src/api/iam/directory.ts` | 同上。转移请求的整个对象进入明文 JSON |
| 成员当前用户 | 无 | 管理台没有调用点。后端接口改为整体加密，本仓库不新增页面 |

挑战重发仍在 `packages/admin-core` 现有的挑战处理里。重发前重新生成 CEK、nonce、时间和 IV。

## 数据模型

共享包对外保留一个加密标记，语义是两个方向都加密。删除 `mode: "whole" | "field" | "data_only"` 和字段名列表。

清单在浏览器里的状态：

| 状态 | 行为 |
|---|---|
| 没有清单 | 加密调用先取清单。登录失败则停止 |
| 有效清单 | 只用 `active` 公钥 |
| 过期或验签失败 | 不加密。登录不再回退到旧缓存 |
| 世代过低 | 拒绝，并保留原来记住的最高世代 |

构建内置根公钥和最低世代。最低世代由发布该前端的人在构建时写入，日常请求不能把它改低。

## 组件与页面影响

没有页面四件套改动。`crypto-feedback` 增加结果未知，避免未认证响应里的文案被直接展示成业务成功。

`docs/envelope-crypto.md` 和 `docs/network.md` 改成 `h2` 的使用说明。`scripts/verify-same-origin-login-browser.mjs` 改为签名清单和整体加密。

## 与 CONSTITUTION 符合性

| 原则 | 符合 | 说明 |
|---|---|---|
| Monorepo 边界 | ✅ | 加密和 KeyStore 在 `packages/`。插件只保留调用标记 |
| 四类目录与依赖方向 | ✅ | `sm-crypto-v2` 加在 `packages/shared`。插件不互相依赖 |
| 页面结构、API 命名 | ✅ | 不新增页面。现有 `XxxAPI` 的返回类型仍是 `Promise<R<T>>` |
| 类型安全与清洁代码 | ✅ | 删除模式联合类型时补上明确类型，不引入 `any` |
| 样式 | ✅ | 无样式改动 |
| 变更流程 | ✅ | 本文件处于 `draft`。`approved` 前不改业务代码，验收前不改 current |
| 构建与依赖 | ✅ | 继续用 pnpm。国密库按需加载，不进入 RSA 路径的首屏依赖 |

## 备选方案

局域网 `http://IP` 用纯 JS 补齐 WebCrypto。这次不采用。安全上下文不可用时直接失败。拒绝安装根证书的客户使用后续的本机连接器，浏览器打开的是本机回环地址，仍运行这一份构建。

管理台不提供“打开页面即安装根证书”。浏览器没有这个能力。根证书的发放方式写在后端变更的设计里。

## 开放问题

- [x] 根公钥和最低世代放在 `packages/shared/src/crypto/trust.ts`。默认最低世代是 1。根公钥是测试生成的 P-256 SPKI 占位，私钥不在仓库里，发布时换成与后端同一份公开根公钥。
- [x] 清单有效期。后端定为最长 30 天。浏览器只实现过期拒绝和世代检查，不在前端写死天数。
