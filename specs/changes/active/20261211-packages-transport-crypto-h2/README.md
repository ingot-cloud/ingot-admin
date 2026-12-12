# 传输加密协议 h2 的浏览器实现

> 状态：implementing

## 协作模式

一人全栈。协议由后端仓库定义，本变更只改浏览器和管理台网络层。

## 背景与动机

标记接口要同时保护请求和响应。现在的共享包仍按 `h1` 组装信封，字段级和“只加密 data”会把一部分 JSON 留在明文里，公钥响应也没有签名。后端变更把协议收成 `h2` 后，浏览器必须按同一份字节契约加密、验签和解密。

## 目标

- 标记接口的请求和响应都由共享加密包处理，调用方不再选择字段或 `data_only`。
- 公钥只从验过签的清单进入 KeyStore。过期清单和被回滚的世代不能用来加密。
- 没有可认证响应时，页面不把调用显示为成功，写请求不自动再发。

## 范围

### In Scope

- `packages/shared` 的加密实现、`packages/admin-core` 的网络拦截器和 KeyStore 接线。
- 现有加密调用点改成整体加密：登录、当前口令、平台账号创建和重置口令、清除应用、租户成员创建、转移所有者。
- 登录仍在每次主动登录时重新获取清单。这是[登录使用当前公钥](../20261204-packages-login-public-key-refresh/README.md)已经验收中的行为，获取到的内容改为签名清单。
- 文档 `docs/envelope-crypto.md`、`docs/network.md`，以及同源登录浏览器脚本。

### Out of Scope

- 服务端过滤器、密钥材料和网关配置。见后端变更。
- 新的业务页面。加密失败沿用现有请求错误提示，文案只区分“结果未知”和普通业务错误。
- 页面防篡改。构建内置的根公钥随前端产物发布，不能代替对产物本身的保护。

## 输入来源

没有 inbox 文件。协议来自后端仓库，本目录的 [API.md](./API.md) 是给前端实现看的副本。

- 接口文档：[API.md](./API.md)
- 需求文档：[REQUIREMENTS.md](./REQUIREMENTS.md)
- 后端来源：`ingot/specs/changes/active/20261211-security-transport-crypto-h2/`

## 工件

- [接口](./API.md)
- [需求](./REQUIREMENTS.md)
- [设计](./DESIGN.md)
- [任务](./TASKS.md)

## 风险与依赖

- 后端变更批准前，本变更保持 `draft`，不改业务代码。
- 国密依赖 `sm-crypto-v2`，只在活动套件是 `SM2_SM4GCM` 时加载。RSA 路径只使用 WebCrypto。
- 会话账本压测工具会打包 `@ingot/shared` 的加密模块，协议切换时一起更新。
- 非 HTTPS 且非 localhost 的页面不能加密。本变更不恢复 `webcrypto-liner`。

## 相关链接

- 后端变更：`ingot/specs/changes/active/20261211-security-transport-crypto-h2/README.md`
- 现有行为：[网络请求](../../../current/packages/network-query/spec.md)、[密码登录](../../../current/ingot-login/password-login/spec.md)

## 实施进度

2026-12-11 更新。状态仍是 implementing。验收前不改 current，不归档。

已完成：共享包、KeyStore、拦截器、标记调用点、国密按需加载，以及加密文档和同源登录脚本的改写。需求里除真实链路以外的单测项已勾上。向量与后端同一份文件，2026-12-11 前端测试通过。`pnpm build:packages` 通过。同源登录脚本对生产构建和夹具 BFF 通过，平台登录和租户登录都完成了清单刷新、请求加密和响应解密。

未完成：真实管理台上的平台登录、修改口令和带查询串 GET 还没有实走。夹具忽略证书错误，也不代替 nginx、网关和服务。响应提示下一把 `kid` 的登录记录还没有。收尾的 current 改写、capability 记录、归档都留到验收之后。

## 完成记录

- 完成日期：
- 关联提交或 PR：
- 更新的 current capability：
- 与原设计的差异：
- 取消原因：
