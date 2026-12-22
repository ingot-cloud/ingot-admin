# 正式验收任务

承接[原总表](../../archive/2026/20261216-common-file-center/TASKS.md)、[P2 部署余项](../../archive/2026/20261216-common-file-center/phases/phase-02-integration/TASKS.md)、[P3 完整任务](../../archive/2026/20261216-common-file-center/phases/phase-03-management/TASKS.md)及[P4 复验](../../archive/2026/20261216-common-file-center/phases/phase-04-extensions/VALIDATION.md)。前端独立记录证据，与[对仓](../../../../../ingot/specs/changes/active/20261222-framework-file-release-acceptance/TASKS.md)逐项对齐。下列项目均待完成。

- [ ] V1 在冻结制品执行 B3V/F3V 和 B3DV/F3DV 余项。在平台和租户核对菜单、按钮、直接请求、批量接口、明暗主题和窄屏。覆盖头像列表、本人下载、断点恢复、分享首次复制、页面缓存与作业查单的失权清理。覆盖 SYSTEM、只读、配置、显式内容、限定组织、发布、全域策略、销毁和租户身份。复验两站人工挑战、远程策略初始分组与取消。
- [ ] V2 保留默认批查 B，验证 50 个不同头像、实际字段与授权计数、命中后撤权和跨组织隔离，记录 C 关闭的决策及未跑范围。
- [ ] P3-04 / V3 分别验证标准版、增强版的 MinIO 热与低命中、双时长、固定和真实联动矩阵、2 RPS 及启动期压力。保留 503、限流、缺图、低命中超时和 P95 超限，逐窗按[双口径](../../archive/2026/20261216-common-file-center/phases/phase-03-management/SINGLE-HOST-SLO.md)比较前后基线，不能用单机抽样替代。
- [ ] P3-05.5 / V4 补齐同版镜像、资源总量、多实例、实际分区、双入口和物理带宽证据。核验 DNS、ACL、证书轮换、故障饱和恢复、切流回退。独立物理节点按现场部署范围另行确认。
- [ ] V5 执行专项负载和长时间稳定性验证。核对连接、内存、对象、额度、副本回收、排队和审计，记录失败与恢复时间。
- [ ] P4 验证站点实际授权、私有桶与受管别名、代理配对、挑战策略分发及扩展启停。演练分享回收、分片释放、迁移冲突保留和反向切回。
- [ ] P3-05.7 与[现场验收](../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#file-center)按版本汇总原始证据、计数与未测项。两仓分别签收并评审正式发布。当前阻断发布。

## 2026-12-22 部署材料与使用说明复核

本机复核对应[文件中心联合交付](../../../../deploy/web/README.md#文件中心联合交付)，与后端 20261222-framework-file-release-acceptance 核对。现场任务继续保留。

- Node 22.17.0、pnpm 10.12.4 使用临时 TEST 公开信任输入构建平台与租户两端。检查专属帮助正文隔离。平台插件 187 项、帮助插件 21 项、两宿主内容测试共 4 项通过，文档、分层边界、改动文件 ESLint 和类型检查通过。
- 本地 Chrome 使用构建产物和模拟会话通过 23 项用例，含六个页面的「使用说明」、分片、分享与空间管理。列表请求返回 503 时仍可打开[平台文件中心说明](../../../../apps/admin-platform/src/help/articles/platform-file-center.md)。未使用真实站点账号。
- Web 发布脚本 10 项、站点工具 15 项及隔离 Nginx 上传预检 19 项通过。以测试镜像记录和实际前端目录核对 Web 包与后端联合包的 nginx 目录摘要，单、双副本渲染结果与源码相同。未在客户环境部署证书、代理和存储，未执行性能验收。
