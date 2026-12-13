# 性能专项任务

- [x] P00 双仓从主变更L07-P独立承接门槛、历史失败证据和发布阻断；不宣称通过。
- [x] P01 用户确认首轮目标应用规格、数据库拓扑、峰值 QPS、负载组成及基线/待测版本。见 [P01 输入](./DESIGN.md#p01-inputs)。
- [x] P02 [压测方案](../../../../../../ingot/specs/changes/archive/2026/20261115-security-session-ledger-performance/P02-PERFORMANCE-PLAN.md)已复核采样、预热、时长、错误率预算、复现及安全回归。用户授权实施本专项。
- [x] P03 本机实施与预检完成。两版本机启动、发压与验收统计、数据库与调用方采样、含换码修复的六服务候选制品、A/B 同规模实库浏览器身份池、A 的 IAM 审计写入预检、集中 RT 轮换、撤销审计恢复、冷缓存复位及三节点 GR 经 Router 切主的会话验证已取得[本机证据](../../../../../../ingot/specs/changes/archive/2026/20261115-security-session-ledger-performance/P03-EVIDENCE.md)。正式执行移交 [LP01–LP03](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#ledger-performance)。
- [x] P04 本机优化与回归完成。[容量、灰度和故障模拟](../../../../../../ingot/specs/changes/archive/2026/20261115-security-session-ledger-performance/LOCAL-SIMULATION.md)覆盖本机可核对范围。现场复验移交 [LP04](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#ledger-performance)。
- [x] P05 汇总本机证据、核对并回收临时资源。最终制品与环境核对、正式签收及放行移交 [LP05](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#ledger-performance)，持续阻断。
- [x] P06 经用户确认更新开发基线、同步索引并归档双仓同名变更。

P00–P06 的本机范围已收口。现场性能标准、最终验收和发布授权保持独立。

## 2026-12-12 传输加密 h2 交接

- 双仓正式要求已移交 [LP02](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#ledger-performance)。P03、P05 正式压测按每个待测版本核对匹配的前端共享包、网关与清单根。使用 h2 的版本须记录构建、清单世代、活动套件与登录刷新开销。检查登录提交只发一次，未认证的成功正文不能计为成功。记录版本差异对 A/B 可比性的影响。

`20261211-security-transport-crypto-h2` 已覆盖工具适配和夹具回归。正式负载、容量统计、运行资源回收及放行沿用原标准，由目标环境发布验收专项执行。

## 2026-12-13 本机复验

- [x] P03 本机子项。历史 A 显式选择 h1，当前版本按 h2 核对验签、单次登录提交与统计。两版浏览器回归通过。当前六服务双入口记录挑战拒绝，按 P02 停在预检。[本机证据](../../../../../../ingot/specs/changes/archive/2026/20261115-security-session-ledger-performance/LOCAL-VALIDATION-20261213.md)
- [x] P04 本机子项。复测 JFR、逾期指标、空闲 SQL、领取、GR 切主、混部、保留边界与容量快照。后端实现及证据归入 ingot 同名变更。
- [x] 2026-12-13 用户确认正式未验事项由 [目标环境发布验收](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#ledger-performance) 承接，LP01–LP05 均待验。
