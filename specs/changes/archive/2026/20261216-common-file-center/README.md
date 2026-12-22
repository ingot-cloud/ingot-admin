# 20261216-common-file-center · 统一文件接入与平台文件中心

> 状态：completed

## 2026-12-22 功能归档

用户确认两仓 P1–P4 本机功能验收通过并授权本地归档。前期提交 2451dc4、76643ee，P4 及最终修复已提交到本仓 main（`3e36508`）。关联 [20261216-framework-file-center](../../../../../../ingot/specs/changes/archive/2026/20261216-framework-file-center/README.md)。[最终复审](./FINAL-REVIEW.md)覆盖本轮实测、既有证据与未测条件。

- 当前基线已更新至[统一文件接入与文件中心](../../../../current/common/file-center/README.md)、[平台能力](../../../../current/base/platform-capabilities/spec.md)、[IAM 页面](../../../../current/base/iam-management/spec.md)和[登录交付](../../../../current/ingot-login/password-login/spec.md#会话交付与私有文件)。
- 两宿主共用按引用读取和图片保存，治理页面只在平台。按批准的入口调整使用同站专用文件代理，实验头像上下文 C 保持关闭。首次分享地址仅显示一次，分片续传要求重选原文件，扩展按服务端能力开放。按用户确认将完整性能和目标环境从功能验收拆出，没有放宽正式判据。
- AGENTS 的宿主、插件和共享包边界继续适用，编码与 UI 技能无需改动。修正 in-api 的图片保存及查单示例，补齐双站代理交付手册。现有帮助插件提供通用导航，无旧直链教程需要替换。文件操作说明纳入当前页面基线，未改应用菜单或帮助路由。
- 已移交[双宿主文件交互与发布验收](../../../active/20261222-common-file-release-acceptance/TASKS.md)。保留既有失败与全部正式发布条件，未推送或部署到目标环境。

### 归档复核

Node 22.17.0 和 pnpm 10.12.4 下文档检查通过。Web 部署测试 15 项通过，FC1 副本与后端归档原文逐字节一致。

## 分阶段记录

以下为各轮当时的状态与决定，以本页归档结论为准。
>
> [P4](./phases/phase-04-extensions/TASKS.md) 已完成[隔离联验](./phases/phase-04-extensions/EXTENSIONS.md)和[本机双站点功能复验](./phases/phase-04-extensions/VALIDATION.md)，保持 validating。[最终复审](./FINAL-REVIEW.md)通过，双站点人工登录滑块和分享挑战后单次写入已核验。各扩展开关默认关闭，完整性能验收暂缓，目标环境与正式发布门禁保留。

> 2026-12-21 [P3 功能复核](./phases/phase-03-management/FUNCTIONAL-REVIEW.md)通过。按用户最新确认，已满足 P4 开发准入条件，尚未开工。完整性能验收暂缓，正式发布仍受门禁约束。以下历史结论按当时口径保留。

> 2026-12-21 [IAM 就绪、故障转移与 P3 复审](./phases/phase-03-management/FAILOVER-REVIEW.md)完成本机双站点验证。两版权限各 243 次，增强版单副本退出后事件自动确认。P3 仍开放，完整性能验收暂缓，P4 未准入，保留正式发布门禁。

> 2026-12-21 用户确认采用[单机业务 P95 标准](./phases/phase-03-management/SINGLE-HOST-SLO.md)。V3 单机标准版、增强版均验绝对时间和增量。10% 增幅告警，前后基线差超过 10% 仍不通过。独立物理部署不列入本阶段验证。既往结果、独立专项和正式发布门禁保留。 [权限联验](./phases/phase-03-management/PERMISSIONS-RECHECK.md)通过，P4 未准入。
> 2026-12-20 [宿主调度与矩阵复测](./phases/phase-03-management/V3-HOST.md)完成本机 B 固定和联动各 102 窗，另有 120 窗补测。主矩阵 125/152 个压力窗 P95 超限，P3 未通过，P4 未启动。
> 2026-12-20 [冷启动与混合负载复核](./phases/phase-03-management/V3-READINESS.md)在本机分档就绪后完成原预热，保留未分档的 429 对照。业务 P95 仍超限，P3 开放。
> 2026-12-20 [网关与 JVM 复测](./phases/phase-03-management/V3-TRANSIT.md)已定位可运行等待和基线波动。稳定基线下 P95 仍超限，P3 保持开放。
> 2026-12-20 [启动与基线复测](./phases/phase-03-management/V3-STARTUP.md)区分入口和上游拒绝，保留原预热、双口径性能门槛及目标环境门禁。
> 2026-12-20 [逐请求关联与主库连接重建](./phases/phase-03-management/V3-CHAIN.md)已在本机核实七类连接和业务链路。P95 仍超限，正式门禁保持。
> 2026-12-20 [Auth 与 IAM 文件专池](./phases/phase-03-management/V3-AUTH-POOL.md)追加本机 JVM 恢复、主库按来源计时和 P95 对照。未达到 P4 准入。
> 2026-12-20 [IAM 专池和主库预算](./phases/phase-03-management/V3-IAM-POOL.md)核实同版权威实例隔离和宿主竞争。业务 P95 仍超限，P3 未退出。
>
> 2026-12-20 [Auth、IAM 接收端复测](./phases/phase-03-management/V3-RECEIVERS.md)记录请求分派、线程等待、连接借用、日志和 GC 对照。V3 仍未通过，P4 暂停。
>
> 2026-12-19 [分区复测](./phases/phase-03-management/V3-PARTITION.md)记录采集修正后稳定基线下的头像、下载及目录超限，P4 暂停。
>
> 2026-12-19 [直连负载校准](./phases/phase-03-management/V3-CALIBRATION.md)已记录分区、缓存和真实联动结果。业务延迟仍超限。保留 P3 复核，不进入项目 P4。
>
> 2026-12-19 [部署与回退](./phases/phase-03-management/V4-TOPOLOGY.md)记录 .5 本机结果和 .6 关闭 C 的依据。继续补验部署和性能，P4 暂停。
>
> **P3-05.1 和 P3-05.2 第三轮整改及关键复验已完成。** 2026-12-19 [第三轮记录](./phases/phase-03-management/V1-ROUND3.md)列明覆盖范围及远程登录初始分组的独立问题。用户已确认两仓按[阶段任务](./phases/phase-03-management/TASKS.md#p3-05)完成 P3 剩余工作，达到项目 P4 准入条件后停下。完整 V1、P3 性能及发布门禁仍开放。
>
> 历次记录见[首轮](./phases/phase-03-management/DIRECT.md)、[复验](./phases/phase-03-management/V1-RECHECK.md)、[二次联验](./phases/phase-03-management/V1-FOLLOWUP.md)和[人工挑战](./phases/phase-03-management/V1-HUMAN.md)。
> 创建于 2026-12-16 · 一人全栈协作 · P3 默认 MinIO 双口径性能门禁未通过，P4 未启动

## 目标与范围

平台和租户的列表、资料与「我的下载」复用一套私有文件读取及上传能力。平台管理员在现有「系统设置」中治理文件、策略、存储、分享、回收站和审计。P3-05 目标为 50 张同批可见头像只增加一次同源文件请求，文件流量不经任何 Ingot Gateway。普通用户不接触对象存储地址或厂商错误。

- P1 公共协议、二进制请求、上传绑定、批量图片与代理入口。
- P2 两宿主从首个业务请求直接接入 FC1，含写入矩阵、查单、本人下载和性能验收。
- P3 仅平台文件管理、策略、空间查看、回收站和操作日志。
- P4 受控分享、分片与续传、配额和新系统内的受管空间搬运。

不改变登录体系、工作簿业务权限或平台帮助制品的独立发布方式。不在租户端开放平台管理功能，不交付第三方 App 的界面。

## 输入来源与工件

- 后端 [20261216-framework-file-center](../../../../../../ingot/specs/changes/archive/2026/20261216-framework-file-center/README.md) 涵盖同四阶段的服务、来源适配、网关、存储和交付。两仓独立批准。
- [API.md](./API.md) 原文件为[后端 API.md](../../../../../../ingot/specs/changes/archive/2026/20261216-framework-file-center/API.md)，直接代投递并逐字复制。inbox 无用户附件。字段、错误码与枚举以后端为准。
- [REQUIREMENTS.md](./REQUIREMENTS.md) 来自本次会话确认的整体方案及原有页面契约。[DESIGN.md](./DESIGN.md) 定义页面、组件、请求与交付边界。[TASKS.md](./TASKS.md) 汇总每阶段执行、验证和回退条件。

## 本轮评审

**P3-05 第一轮（九项修订后）**。默认 B 路径只读已交付会话，在 IAM 实时批查 50 个不同引用。先验证共享服务业务预留，再验证单机标准版与单机增强版。C 是可独立关闭的头像上下文实验。性能要求保留默认 MinIO、102 窗和逐窗双口径分档门槛，另验基线稳定性、写入、后台作业与长稳负载。历史数据只用于校准。

先看[独立入口设计](./DESIGN.md#p3-05)、[浏览器契约](./API.md#p3-05)、[实施顺序](./phases/phase-03-management/TASKS.md#p3-05)和[验收表](./phases/phase-03-management/ACCEPTANCE.md#p3-05)。资源预留见[资源隔离复验](./phases/phase-03-management/V4-CAPACITY.md)、[真实业务联验](./phases/phase-03-management/V4-JOINT.md)、[写入定频复测](./phases/phase-03-management/V4-WRITES.md)及[查单分段复测](./phases/phase-03-management/V4-RECEIPTS.md)。P1、P2 和 P3-04 记录描述当时部署。P3-05 条款按已批准范围替代文件路由、身份中继、缩略图优化和部署的旧要求，其他权限、事务、性能与发布约束继续生效。

2026-12-18 的[原架构复验](./phases/phase-03-management/AUTH-PERF.md)中，业务 Gateway 文件路由已为零，文件控制及上传预检仍经文件专用 Gateway。本轮已移除后一跳，保留可信反代。单机和独立部署均以同源入口为准。先验证直连的安全等价性，再单独评估列表优化，禁止以迁移旧系统、放宽鉴权或降低负载作为前提。

## 评审顺序

1. [P1 请求与头像](./phases/phase-01-foundation/TASKS.md) 和 [P2 业务接入](./phases/phase-02-integration/TASKS.md) 重点看表单保持、清空、结果未知、下载可用性与性能预算。
2. [P3 平台管理](./phases/phase-03-management/TASKS.md) 和 [P4 扩展](./phases/phase-04-extensions/TASKS.md) 重点看显式授权、逐引用操作、有效策略、分享失效和刷新后续传。

## 评审提示

现有菜单名为「系统设置」，沿用原平台插件。面向全新项目，单一 FC1 协议，无旧系统迁移、双读或协商头。私有预览与下载需要指纹及租户会话头。SYSTEM 动态权限不自动展示高风险操作。按当前引用与服务器许可展示发布、分享和内容操作。单流默认 30 分钟，分片默认 24 小时。大文件优先流式落盘，缺少该能力的浏览器降级范围见设计，需与目标浏览器清单一起评审。平台管理端只向有权限的存储管理员展示驱动枚举。

依赖[会话上下文](../../../../current/security/session-context/spec.md)、[网络约定](../../../../current/packages/network-query/spec.md)、[统一头像](../../../../current/packages/admin-ui-foundation/spec.md)、[我的下载](../../../../current/packages/download-center/spec.md)和[目标环境验收](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/README.md)。[帮助中心](../../../active/20261103-common-help-center/README.md)仍有独立保护任务，共享入口需回归，无权改变其验收状态。

## 完成记录

2026-12-16 用户明确批准两个 change（approved），授权 P1 隔离实施与联合验收，结束后停下复审。

2026-12-16 进入 implementing，仅 B1/F1。FC1 契约与样例已核对，SHA-256 为 `0b1889ef3baf8bfde635685dc5e6e513541c91d3c9961740ef1bd40033ce0ae2`。P2–P4 未启动。

2026-12-16 首轮只验证了 1 个有效引用和 49 个缺失引用。复审后按[阶段任务](./phases/phase-01-foundation/TASKS.md)补验，MinIO 与 RustFS 均通过 50 张不同有效头像的[隔离联合复验](./phases/phase-01-foundation/ACCEPTANCE.md)。

2026-12-16 用户指示继续实施，进入 [P2](./phases/phase-02-integration/TASKS.md)。业务联验与性能分别记录，P3、P4 及生产放量未启动。

2026-12-17 [P2 本机收尾验收](./phases/phase-02-integration/FINAL.md)通过。保留独立的目标环境和正式性能门禁。未开始第三阶段。

2026-12-17 两仓六项复审修正与[第二阶段重新验收](./phases/phase-02-integration/RECHECK.md)通过。后续阶段及目标环境容量验收尚未开始。

2026-12-17 用户批准开始[第三阶段](./phases/phase-03-management/TASKS.md)，限平台文件治理。按既定接口联验，P4 和目标环境放量不在本次范围。

2026-12-17 [第三阶段本机联验](./phases/phase-03-management/ACCEPTANCE.md)完成。管理和自动清理默认关闭，B3V、F3V 随后完成[真实会话与性能复验](./phases/phase-03-management/RECHECK.md)。P4 未启动。

2026-12-17 [P3 二次复验](./phases/phase-03-management/CLOSURE.md)曾重新打开第三阶段门禁。功能验证完成，性能门禁仍开放，未进入 P4。

2026-12-17 [P3 性能专项](./phases/phase-03-management/PERFORMANCE.md)完成。独立文件库与 RustFS 本机组合通过真实联验、拆分、混合和原时长复核。未进入 P4。

2026-12-17 [默认 MinIO 与双口径复验](./phases/phase-03-management/DUAL.md)更新本机判定。P3-01、02、03、05、06、07 已完成，两组均有 P95 超限，P3-04、B3V 与 F3V 仍开放。历史单口径结果不再作为阶段通过依据。P4 未启动。

2026-12-18 [第三阶段资源隔离复验](./phases/phase-03-management/ISOLATION.md)完成。默认 MinIO 热、低命中各 51 窗，分别有 31、34 个压力窗超限。P3-04、B3V、F3V 仍开放，未开始第四阶段。
