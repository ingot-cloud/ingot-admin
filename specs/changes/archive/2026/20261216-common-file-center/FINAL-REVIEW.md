# 文件接入与平台文件中心 P1–P4 最终功能复审

> 复审后的决定见[功能归档](./README.md)。用户已确认验收，当前基线已更新。以下记录复审当时的结论，[正式发布验收](../../../active/20261222-common-file-release-acceptance/TASKS.md)仍开放。

**本机功能复审通过，建议进入用户验收。** 状态保持 validating，未合并或归档。关联 [20261216-framework-file-center 后端复审](../../../../../../ingot/specs/changes/archive/2026/20261216-framework-file-center/FINAL-REVIEW.md)。下表区分本轮实测与沿用的分阶段证据。

## 问题与修复

- **中优先级，分片操作号丢失，已修复。** 同一 MultipartUpload 实例取消请求断网后，再次调用 cancel 会重新生成操作号。摘要计算时也能并发启动第二次操作。查单若拿到其他会话的结果，旧实现先清空操作号，可能把它当作本次结果。页面已有按钮禁用，但共享 SDK 可直接调用。两项新增单测在修复前均失败。
- 现在同一实例串行执行上传、取消与查单，执行中拒绝并发调用。结果不明时保留幂等键，先核对原单。核对取消要求同一上传且为 CANCELLED，完成要求同一上传、BOUND 和 fileId。错单不清除原号。分片单测共 9 项通过。
- 新增 Chrome 回归模拟 DELETE 响应丢失。首次查单返回其他会话的取消回执，页面仍禁用取消，第二次查到本会话才结束待核对状态。两次 GET 使用同一操作号，DELETE 只有一次。未在真实业务链路制造错单。
- **高优先级，迁移作业超出授权范围时暴露编号，后端已修复。** 身份失去部分组织后，已有与未知作业均返回 404，原单也为 404。完全撤权返回 403。原有查询组件覆盖 403、404 清除旧进度。真实迁移、撤权与切回结果详见后端报告。

## 人工挑战与真实请求

1. 本机隔离 HTTPS 两站点分别按正常登录策略返回 412。用户在 Chrome 通过滑块，验码 S0200，登录与 bootstrap 均 200。租户选择组织进入成员页后打开平台分享深链，显示 404，未发平台管理请求。
2. 分享挑战另用临时写入策略。首次等待超时，之后 File 和 Gateway 的 scope 不一致，均未新增分享。两端同步规则后，为单独验证文件写入，在隔离环境调整登录匹配路径准备会话。用户通过真实分享滑块，按用户授权由自动化点击浏览器“确定”。未更改产品默认策略。
3. 创建请求先 412，再 200。两次 POST 的正文和非空 Idempotency-Key 相同。数据库分享由 6 条增至 7 条，只有一次新增提交。匿名下载 8,388,623 字节，核对 no-referrer、关闭后路由和浏览器存储无链接，随即撤销，原地址 404。服务端与代理日志未发现测试凭据。取消、配额与 PUT 遇挑战无写入见[前轮实测](./phases/phase-04-extensions/VALIDATION.md)。
4. 两站真实接口覆盖越权访问、配额拒绝与调额、重复分片、完成、本人查单、匿名过期、授权收紧再恢复。两组文件往返迁移 4 次，每次下载对比原件和 Range，并核对租户拒绝。组织 Logo 与平台附件混合迁移后，失去组织权限只隐藏 Logo，恢复范围后可重新查看作业。

## 复审矩阵

| 编号 | 通过依据与边界 |
| --- | --- |
| F01 公共 SDK | 本轮共享请求、取消、超时、有限重试及查单回归。分片保留原键，不自动重建会话 |
| F02 接口契约 | [FC1 副本](./API.md) 与后端逐字节相同。控制面走 /api/file/v1，二进制走 /files/v1。核对 POST 建单、PUT 分片、POST 完成、PATCH 绑定、GET 原单与 DELETE 撤销，字符串版本、带引号的 If-Match、UTC 到期、权限码和加密边界未变 |
| F03 图片 | 本轮租户成员头像、组织 Logo 绑定。批查去重、占位、失效清理及旧组织响应隔离复用 [P1](./phases/phase-01-foundation/ACCEPTANCE.md)、[P2 每行头像](./phases/phase-02-integration/RECHECK.md)及[身份竞态](./phases/phase-03-management/V1-RACES.md) |
| F04 编辑 | 以新图凭证提交，字段缺省保留、显式清空、重选与保存失败复用 [P2 联验](./phases/phase-02-integration/FINAL.md)和[四处回包丢失复验](./phases/phase-02-integration/RECHECK.md) |
| F05 下载中心 | 本轮实际附件全文和分段下载。本人任务、导出中断、撤权、到期和初始密码领取边界复用 [P2 收尾](./phases/phase-02-integration/CLOSURE.md)和[补验](./phases/phase-02-integration/FINAL.md) |
| F06 文件管理 | 本轮平台插件测试及 Chrome 列表、详情、引用和首次链接。搜索、筛选、统计、分页、预览及批量可见项复用 [P3 验收](./phases/phase-03-management/ACCEPTANCE.md) |
| F07 策略与回收 | 本轮实际策略收紧和恢复。预览、冲突、发布撤回、删除保护、恢复、永久清理与审计复用 [P3 联验](./phases/phase-03-management/RECHECK.md)及[作业复核](./phases/phase-03-management/FUNCTIONAL-REVIEW.md) |
| F08 分享 | 本轮覆盖入口交集、首次复制、关闭与页面切换清除、回包丢失、撤销、旧链接不复活。创建成功不再刷新整页丢失链接，IAM 重启及临时 503 复用[双站点复验](./phases/phase-04-extensions/VALIDATION.md) |
| F09 分片 | 本轮暂停、网络中断、刷新重选、已收片跳过、错单、限流、到期和取消。实测首片重复接收不重复计量，另由测试核对双片并发一片失败时另一片可完成 |
| F10 存储 | 本轮别名、容量、调额、禁用、排队、失败原因、迁移响应丢失、按原号跟踪。开关关闭仍可见基本列表，权限撤回清除草稿 |
| F11 权限 | 本轮两站登录与深链隔离、SYSTEM 缺显式授权受限、范围收窄和恢复。只读、配置、内容、跨组织、租户成员及按钮组合复用[权限复核](./phases/phase-03-management/PERMISSIONS-RECHECK.md)与[双布局验证](./phases/phase-03-management/FAILOVER-REVIEW.md) |
| F12 UI 与工程 | 本轮 Chrome 生产预览含窄屏深色配额、默认主题、错误和空态。复核页面状态、组件复用、权限变化与禁重。两宿主构建、插件和依赖边界检查通过 |

错误处理分层核对。401 交还身份处理，403/404 清除不可见内容，409 核对版本，410 提示失效，412 仅在可信前置挑战后确认继续，413 提示上限，429 有限退避或保留原单，503 或网络结果未知先核对。依赖故障、事件重投、开关重启与恢复复用[故障联验](./phases/phase-03-management/V4-JOINT.md)及[P4 扩展](./phases/phase-04-extensions/EXTENSIONS.md)。

## 自动化执行

使用 Node 22.17.0、pnpm 10.12.4，隔离目录构建。Chrome 生产预览以模拟接口注入异常，与上述真实服务联验分别计数。

| 检查 | 结果 |
| --- | --- |
| pnpm build:packages、admin-core 类型检查、两后台宿主 build、平台 E2E 类型检查 | 通过 |
| pnpm test:packages | 1,004 项通过，其中 admin-core 688 项。较早一次在主题测试结束后触发 window 定时器异常，重跑及修复后整组均通过，未改无关主题代码 |
| shared 单测、pnpm check:plugins | shared 24 项，插件 386 项含平台 187 项，插件类型检查通过 |
| Playwright Chrome | file-extensions 9 项、file-storages 8 项，合计 17 项通过 |
| deploy/web/tests/test_web.py | 在临时环境补齐声明的 cryptography 依赖后 15 项通过 |
| pnpm check:boundaries、pnpm lint:check | 分层通过，0 错误，121 条既有警告 |

## 归档与发布

本轮未发现仍阻断功能验收的问题。FC 保留 AGENTS、技能、示例、帮助与交付文档的最终核对。用户验收并合并后更新 current、完成记录与跨仓归档链接。部署时先更新数据库、IAM、Auth、File 和代理，再上线页面，扩展开关默认关闭。

[既有门禁](./phases/phase-03-management/FUNCTIONAL-REVIEW.md)继续保留。冻结制品的完整角色和交互表、V3 完整性能、V5 长稳、独立节点、目标 DNS、证书、网络、实际授权和回退未在本轮验收。既有时延及低命中失败仍在，不能据此发布。
