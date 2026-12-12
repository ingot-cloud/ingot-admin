# 传输加密协议 h2 的浏览器实现

> 状态：completed

## 协作模式

一人全栈。协议由后端仓库定义，本变更只改浏览器和管理台网络层。

## 背景与动机

标记接口要同时保护请求和响应。改造前的共享包按 `h1` 组装信封，字段级和“只加密 data”会把一部分 JSON 留在明文里，公钥响应也没有签名。后端变更把协议收成 `h2` 后，浏览器必须按同一份字节契约加密、验签和解密。

## 目标

- 标记接口的请求和响应都由共享加密包处理，调用方不再选择字段或 `data_only`。
- 公钥只从验过签的清单进入 KeyStore。过期清单和被回滚的世代不能用来加密。
- 没有可认证响应时，页面不把调用显示为成功，写请求不自动再发。

## 范围

### In Scope

- `packages/shared` 的加密实现、`packages/admin-core` 的网络拦截器和 KeyStore 接线。
- 现有加密调用点改成整体加密：登录、当前口令、平台账号创建和重置口令、清除应用、租户成员创建、转移所有者。
- 登录仍在每次主动登录时重新获取清单。这是[登录使用当前公钥](../../../active/20261204-packages-login-public-key-refresh/README.md)已经验收中的行为，获取到的内容改为签名清单。
- 文档 `docs/envelope-crypto.md`、`docs/network.md`，以及同源登录浏览器脚本。

### Out of Scope

- 服务端过滤器、密钥材料和网关配置。见后端变更。
- 新的业务页面。加密失败沿用现有请求错误提示，文案只区分“结果未知”和普通业务错误。
- 页面防篡改。构建内置的根公钥随前端产物发布，不能代替对产物本身的保护。

## 输入来源

没有 inbox 文件。协议来自后端仓库，本目录的 [API.md](./API.md) 是给前端实现看的副本。

- 接口文档：[API.md](./API.md)
- 需求文档：[REQUIREMENTS.md](./REQUIREMENTS.md)
- 后端来源：`ingot/specs/changes/archive/2026/20261211-security-transport-crypto-h2/`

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

- 后端变更：`ingot/specs/changes/archive/2026/20261211-security-transport-crypto-h2/README.md`
- 现有行为：[网络请求](../../../../current/packages/network-query/spec.md)、[密码登录](../../../../current/ingot-login/password-login/spec.md)

## 实施进度

2026-12-12 用户确认两仓 h2 变更验收归档。目标环境发布验收独立跟踪。

已完成：共享包、KeyStore、拦截器、标记调用点、国密按需加载，以及加密文档和同源登录脚本的改写。需求里除真实链路以外的单测项已勾上。向量与后端同一份文件，2026-12-11 前端测试通过。`pnpm build:packages` 通过。同源登录脚本对生产构建和夹具 BFF 通过，平台登录和租户登录都完成了清单刷新、请求加密和响应解密。

## 2026-12-12 验证进度

`pnpm build:packages`、shared 和 admin-core 类型检查通过。shared 19、admin-core 584、auth-core 41、http-client 40 项测试通过。两套管理台生产构建和同源登录夹具 22 例通过。夹具与集成构建只在隔离副本中使用临时根。

在信任临时 CA 的 Firefox 中，经同源 nginx、Gateway 和真实服务完成平台登录、改口令、重新登录和 M001 轮换提示验证。默认滑块挑战触发 412，自动化成功路径仅在隔离 Gateway 关闭挑战后运行。管理台没有 Member GET 调用点，在同源页面通过共享包和 Axios 完成带查询串 GET 的防篡改、解密及防重放验证。初测普通 App 令牌缺少 `org`，解密得到 401。后端修复会员租户绑定和权限快照隔离后，用 Firefox 在本机回环页面加载共享包直连临时 Gateway，解密得到 200 和 S0200，确认昵称、角色及租户列表，篡改和重放均被拒绝。

详见[两端验证记录](../../../../../../ingot/specs/changes/archive/2026/20261211-security-transport-crypto-h2/VALIDATION.md)。两仓的正式验收与 current 同步已完成。

归档前复跑共享包构建及上述 684 项单测。另以隔离构建核对环境根和最低世代，并读取 CLI 生成的 RSA 与国密清单封装 GET，见[归档前复核](../../../../../../ingot/specs/changes/archive/2026/20261211-security-transport-crypto-h2/VALIDATION.md#归档前复核)。实际交付制品的构建与核对由后端交付流程 T7 跟踪。

## 完成记录

- 完成日期：2026-12-12
- 关联提交或 PR：`32d3b5f`（基础实现）、`f9a5941`（GET、双签及挑战重发）
- 更新的 current capability：[packages/network-query](../../../../current/packages/network-query/spec.md)、[ingot-login/password-login](../../../../current/ingot-login/password-login/spec.md)、[org/settings](../../../../current/org/settings/spec.md)、[common/gateway-challenge](../../../../current/common/gateway-challenge/spec.md)
- 与原设计的差异：标记 GET 保留原始查询串，通过唯一的 `In-Crypto-Tag` 传输空明文信封，不发送正文。换根双签的 payload 必须逐字节一致，过渡单根客户端验证内置根，新旧双根客户端分别验证两签。两项均于 2026-12-12 经用户确认。
- 取消原因：不适用
