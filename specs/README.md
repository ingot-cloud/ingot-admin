# ingot-admin 变更规格

本目录存放前端能力规格与进行中的变更，与工程文档（`docs/`）、AI 编码规范（`.agents/skills/`）互补。

面向公司实际协作：后端（或同一人）产出接口文档 → 丢进 `inbox/` → Agent 生成 change（`draft`）→ 确认后施工。不套用标准 SDD / OpenSpec / Spec Kit。

Agent 施工门禁见根目录 [AGENTS.md](../AGENTS.md)。

## 目录结构

```text
specs/
├── README.md                 # 本文件：工作流与约定
├── CONSTITUTION.md           # 项目不可协商原则
├── inbox/                    # 投递区：人丢接口/需求，Agent 消费后清空
├── current/                  # 已上线的页面行为规格
│   └── <domain>/
│       └── <capability>/
│           ├── README.md
│           └── spec.md
├── changes/
│   ├── active/               # 进行中的变更（Agent 生成，人不用手建）
│   │   └── <change-id>/
│   └── archive/              # 已完成变更（按年归档）
│       └── <year>/
│           └── <change-id>/
└── templates/
    ├── current/
    └── change/
```

## 与其他文档的关系

| 路径 | 用途 |
|------|------|
| `AGENTS.md` | Agent 施工门禁 |
| `docs/` | 工程/运维指南（构建、CI、TS 配置） |
| `specs/` | 前端变更规格与接口投递 |
| `.agents/skills/` | AI 编码规范与提交规范（实现层约束） |
| `plugins/<plugin>/src/pages/` | 源码目录导航（可链接到 `current/`） |

接口真相在后端仓库；本仓库的 `API.md` 是本次前端对接用的副本，不维护独立契约库。

## 域（domain）命名

与现有业务域对齐，使用小写 kebab-case：

| domain | 说明 |
|--------|------|
| `base` | 平台配置（应用、菜单、权限、角色、字典等） |
| `security` | 安全中心 |
| `admin` | 后台管理 |
| `member` | 会员管理 |
| `develop` | 开发工具 |
| `aam` | AAM 模块 |
| `common` | 跨域公共能力 |
| `org` | 组织架构 |
| `ingot-login` | 登录应用 |
| `packages` | 共享包（utils、hooks 等） |

`capability` 为域下的具体能力，如 `role-management`、`access-protection`。

## 给人：日常怎么用

1. 把后端接口文档（以及可选的需求文档）放到 [`inbox/`](./inbox/README.md)
2. 对 Agent 说：根据 inbox 生成本次变更 spec（可补充页面放哪、范围）
3. 审 Agent 产出的 `changes/active/<change-id>/`；确认后让 Agent 开工（状态 `approved` → `implementing`）
4. 验收通过后归档（见下方）

不要自己建 `change-id` 目录，也不用先复制模板。同一句话里「生成并实现」时，Agent 仍会先停在 `draft` 等你确认。

### 两种协作模式

- **前后端分离**：后端交付接口文档 → 丢进 inbox（需求可一起丢）→ Agent 生成 change → 确认后实现
- **一人全栈**：把自写的或从后端仓拷来的接口/需求丢进 inbox，其余相同

只在对话里贴了后端文件路径、没有拷到 inbox 时，Agent 应把该文件拷进即将创建的 change。

## 给 Agent：根据 inbox 生成 change

详细投递规则见 [`inbox/README.md`](./inbox/README.md)。摘要：

1. 读取指定 inbox（默认根目录；有子目录则按用户指定，或仅当只有一个子目录时自动选）
2. 生成 `change-id = <今天日期>-<domain>-<feature>`；`changes/active/` 已存在同 id 则加后缀，禁止覆盖
3. 从 [`templates/change/`](./templates/change/) 创建 `changes/active/<change-id>/`
4. **移动** inbox 中的接口/需求文件，规范为 `API.md` / `REQUIREMENTS.md`；在 README 记录原始文件名与后端来源，**状态设为 `draft`**
5. 根据输入生成 `README.md`、`DESIGN.md`、`TASKS.md`（接口字段表不要抄进 DESIGN）
6. 确认 inbox 对应位置已空
7. 停在 `draft`，不改业务代码。用户确认后将状态改为 `approved`，开工时改为 `implementing`
8. 实现阶段从该 change 读取需求和接口输入，不再读已消费的 inbox。仍需查阅现行规格、相关源码、测试与工程规范。

inbox 里已有完整后端接口文档时，以移入的原文为准，不必按 `templates/change/API.md` 重写。

施工门禁见 [AGENTS.md](../AGENTS.md)。检索 active 实际目录，按各 change README、TASKS 和最新验收记录确认状态及未解除的独立门禁。实现前阅读 [CONSTITUTION.md](./CONSTITUTION.md) 与 [in-coding-standards](../.agents/skills/in-coding-standards/SKILL.md)。优先读本 change 的 `API.md` 与 `REQUIREMENTS.md`。

## 状态机

状态写在 change 的 `README.md` 顶部（`> 状态：draft`）。

```text
draft → approved → implementing → validating → completed
                                         ↘ cancelled
```

| 状态 | 含义 | 可否改业务代码 |
|------|------|----------------|
| `draft` | spec 刚生成或仍在改 | 否 |
| `approved` | 用户已确认需求和设计 | 可以开始，开工即改为 `implementing` |
| `implementing` | 正在写代码 | 是 |
| `validating` | 实现完成，待验收 | 只改测试/修验收问题 |
| `completed` | 已更新 current，待归档或已归档 | 否（归档） |
| `cancelled` | 取消，记录原因后归档 | 否 |

偏离已批准的 `DESIGN.md` / `API.md` / `REQUIREMENTS.md` 时，先更新 spec 并经用户确认，再继续改代码。实施期间不提前修改 `current/`。

## 变更 ID

```text
<YYYYMMDD>-<domain>-<feature>
```

示例：`20260820-security-session-safety`

由 **Agent 命名**，人不用管。日期为创建日；domain 用上表；feature 为短英文描述。

## 变更目录结构

```text
changes/active/<change-id>/
├── README.md           # 做什么、范围、协作模式、输入来源
├── API.md              # 接口契约（从 inbox 移入）
├── REQUIREMENTS.md     # 页面/交互需求（可选：inbox 未提供则 Agent 根据接口整理）
├── DESIGN.md           # 前端方案：页面拆分、路由、models/api 映射
├── TASKS.md            # 实现清单
└── phases/             # 可选：大功能才拆
```

### 文档职责

| 文件 | 写什么 | 不写什么 |
|------|--------|----------|
| `README.md` | 状态、动机、范围、协作模式、输入来源、完成记录 | 接口字段表 |
| `API.md` | 路径、方法、权限码、请求/响应、枚举、错误码、鉴权与 `R<T>` | 页面布局、组件拆分 |
| `REQUIREMENTS.md` | 用户场景、页面/Tab/操作、验收标准 | 逐字段复制接口 |
| `DESIGN.md` | 页面路径与职责（列表页四件套）、路由、`api/` / `models/` 映射 | 再贴一份接口表（引用 `./API.md`） |
| `TASKS.md` | 可勾选实现项 | — |
| `phases/` | 复杂变更按阶段拆任务 | — |

### 哪些必填

- **README.md、TASKS.md**：始终要有
- **API.md**：前后端分离、或本次对接后端接口时要有
- **REQUIREMENTS.md**：有产品/交互要求时要有；inbox 没给时，Agent 可根据接口和对话补一版场景与验收
- **DESIGN.md**：页面结构不是「照接口做一张 CRUD 表」时要有；简单页可写得很短，但须写清页面路径与 API 映射

## 工作流

```mermaid
flowchart LR
  Drop[把接口/需求丢进 inbox]
  Ask[让 Agent 根据 inbox 生成 spec]
  Draft[状态 draft]
  Confirm[用户确认 approved]
  Impl[implementing 实现]
  Valid[validating 验收]
  Arch[completed 归档]
  Drop --> Ask --> Draft --> Confirm --> Impl --> Valid --> Arch
```

## 归档流程

验收时检查变更是否影响 AGENTS.md、技能、示例与工程文档，记录修订或无需调整的结论。独立性能及目标环境门禁继续按各自记录执行。

变更完成并合并代码后（状态 `validating` → 验收通过）：

1. **更新 current**：把本次**页面行为**（场景、入口、主要操作）写入 `current/<domain>/<capability>/spec.md`。**不要**把整份 `API.md` 合并进 current
2. **链接接口副本**：在 `current/<domain>/<capability>/README.md` 记变更 ID，有接口副本时链到 `changes/archive/<year>/<change-id>/API.md`
3. **移动目录**：状态改为 `completed`，将整个变更目录移至 `changes/archive/<year>/<change-id>/`

取消的变更标记 `cancelled`，记录取消原因后同样归档，不得直接删除。

若 `current/` 中尚无对应 capability，先从 `templates/current/` 复制创建。

## 新建能力规格

```bash
# 示例：为 security 域下的 session-safety 创建规格
mkdir -p specs/current/security/session-safety
cp specs/templates/current/README.md specs/current/security/session-safety/
cp specs/templates/current/spec.md specs/current/security/session-safety/
```

## 原则

实现前请阅读 [AGENTS.md](../AGENTS.md) 与 [CONSTITUTION.md](./CONSTITUTION.md)。先有输入（inbox 或已生成的 change），状态 `approved` 之后再改业务代码。

- [框架统一时间契约与 UTC 处理](./changes/archive/2026/20261008-packages-time-contract/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/packages/time-contract/README.md)

- [公共字段访问控制](./changes/archive/2026/20261010-common-field-access-control/README.md)（completed，2026-10-10 人工验收完成并归档）；[当前能力](./current/common/field-access-control/README.md)

- [框架标签统一](./changes/archive/2026/20261010-packages-unified-tags/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/packages/admin-ui-foundation/README.md)

- [角色版本信息与批量应用](./changes/archive/2026/20261010-base-role-version-application/README.md)（completed，2026-10-11 人工验收完成并归档）；[当前能力](./current/base/role-version-application/README.md)

- [角色详情加载优化](./changes/archive/2026/20261012-base-role-detail-loading/README.md)（completed，2026-10-12 人工验收通过）；[当前能力](./current/base/role-version-application/README.md)

## 近期归档

- [传输加密协议 h2](./changes/archive/2026/20261211-packages-transport-crypto-h2/README.md)（completed，2026-12-12 两仓验收通过）。[网络请求](./current/packages/network-query/spec.md) · [密码登录](./current/ingot-login/password-login/spec.md)

- [平台头像菜单移除切换组织](./changes/archive/2026/20261112-base-platform-user-menu/README.md)（completed，2026-11-12 用户确认测试通过）；[当前页面行为](./current/packages/app-header/spec.md)。

- [IAM 管理页面主变更](./changes/archive/2026/20260913-base-iam-admin/README.md)（completed，2026-11-11 用户确认通过）；[当前页面行为](./current/base/iam-management/README.md)。

- [平台与租户管理台同源登录](./changes/archive/2026/20261031-ingot-login-same-origin/README.md)（completed，2026-10-31用户确认登录、退出、切换组织、多标签页）；[当前能力](./current/ingot-login/password-login/README.md)。

- [部门批量导入导出页](./changes/archive/2026/20261021-org-department-workbook/README.md)（completed，2026-10-21 用户确认测试通过）；[当前能力](./current/org/members-departments/README.md)

- [成员批量变更部门与导入导出页](./changes/archive/2026/20261020-org-member-batch/README.md)（completed，2026-10-21 用户确认验证成功）；[当前能力](./current/org/members-departments/README.md)

- [公共下载中心「我的下载」](./changes/archive/2026/20261021-common-download-center/README.md)（completed，2026-10-21 用户确认验收）；[当前能力](./current/packages/download-center/README.md)

- [已移出成员重新加入](./changes/archive/2026/20261020-org-tenant-member-rejoin/README.md)（completed，2026-10-20）；[当前能力](./current/org/members-departments/README.md)

- [部门负责人独立维护](./changes/archive/2026/20261019-org-department-leaders/README.md)（completed，2026-10-20 用户确认验收完成）；[成员与部门](./current/org/members-departments/README.md)、[组织成员选择](./current/packages/tenant-member-picker/README.md)

- [租户添加成员对话框](./changes/archive/2026/20261018-org-tenant-member-create-dialog/README.md)（completed，2026-10-19 用户要求归档）；[当前能力](./current/org/members-departments/README.md)

- [成员与部门拆为两个子页面](./changes/archive/2026/20261017-org-members-dept-tabs/README.md)（completed，2026-10-17 用户要求归档）；[当前能力](./current/org/members-departments/README.md)

- [顶栏多应用导航交互与分类面板](./changes/archive/2026/20261013-packages-application-navigation/README.md)（completed，2026-10-13 用户验收通过并归档）；[当前能力](./current/packages/app-header/README.md)

- [登录失败保护维度选择交互](./changes/archive/2026/20261012-security-login-failure-dimension-selection/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/security/access-protection/README.md)

- [整页配置表单正文布局](./changes/archive/2026/20261012-common-centered-form-layout/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/common/admin-ui-experience/README.md)

- [平台能力补齐与页面归属整理](./changes/archive/2026/20261012-iam-platform-capability-completion/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/base/platform-capabilities/README.md)

- [访问防护列表与行操作整理](./changes/archive/2026/20261012-security-access-table-refinement/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/security/access-protection/README.md)

- [安全中心页面交互与布局](./changes/archive/2026/20261012-security-page-interactions/README.md)（completed，2026-10-13 用户确认验证完成并归档）；[当前能力](./current/security/credential-policies/README.md)

## 2026-11-06 产品验收归档

- [管理台分步弹层统一布局](./changes/archive/2026/20261106-packages-wizard-layout/README.md) · [当前能力](./current/packages/admin-ui-foundation/README.md)
- [平台与租户统一登录错误提示](./changes/archive/2026/20261106-ingot-login-error-feedback/README.md) · [当前能力](./current/ingot-login/password-login/README.md)
- [App 用户管理平台应用](./changes/archive/2026/20261106-member-platform-application/README.md) · [当前能力](./current/base/platform-capabilities/README.md)
- [组织即时授权与拥有者交互](./changes/archive/2026/20261014-org-tenant-live-authorization/README.md) · [当前能力](./current/org/tenant-live-authorization/README.md)
- [勾选框、单选框与树展开规范](./changes/archive/2026/20261021-choice-controls/README.md) · [当前能力](./current/packages/admin-ui-foundation/README.md)
- [组织用户组工作区](./changes/archive/2026/20261021-org-group-workspace/README.md) · [当前能力](./current/org/group-workspace/README.md)
- [组织设置与所有者转交验密](./changes/archive/2026/20261021-org-settings-profile/README.md) · [当前能力](./current/org/settings/README.md)
- [统一标签录入框](./changes/archive/2026/20261021-selection-field/README.md) · [当前能力](./current/packages/admin-ui-foundation/README.md)
- [组织角色与授权工作区](./changes/archive/2026/20261022-org-role-workspace/README.md) · [当前能力](./current/org/tenant-live-authorization/README.md)
- [普通通讯录下线](./changes/archive/2026/20261024-org-remove-directory-browse/README.md) · [当前能力](./current/org/field-policy/README.md)
- [按资源配置字段策略](./changes/archive/2026/20261027-org-field-policy/README.md) · [当前能力](./current/org/field-policy/README.md)
- [双入口登录页外观](./changes/archive/2026/20261030-ingot-login-appearance/README.md) · [当前能力](./current/ingot-login/password-login/README.md)
- [租户工作台](./changes/archive/2026/20261030-org-tenant-workbench/README.md) · [当前能力](./current/org/tenant-workbench/README.md)

## 2026-11-07 产品验收归档

- [管理台资源目录与授权补齐](./changes/archive/2026/20261106-base-resource-catalog/README.md) · [当前能力](./current/base/platform-capabilities/README.md)
- [授权审计游标分页与可读展示](./changes/archive/2026/20261024-base-authorization-audit-readable/README.md) · [当前能力](./current/base/platform-capabilities/README.md)
- [平台创建流程的全局账号选择](./changes/archive/2026/20261106-base-account-picker/README.md) · [当前能力](./current/base/platform-capabilities/README.md)

## 2026-11-10 归档

- [IAM 登录后接口联合现场与发布验收](../../ingot/specs/changes/archive/2026/20261110-iam-post-login-release-acceptance/README.md)（completed，两端真实会话页面 P95 对照通过）
- [IAM 登录后接口提速与场景提示](./changes/archive/2026/20261109-iam-post-login-read-performance/README.md)（completed，实现及隔离验证完成）

## 2026-12-13 宪章修订

- [管理台插件的请求入口与页面组织](./changes/archive/2026/20261213-common-agent-constitution/README.md)（completed，独立提案归档后修订宪章）。

## 2026-12-13 归档

- [持久会话账本性能专项](./changes/archive/2026/20261115-security-session-ledger-performance/README.md)（completed，本机实施与模拟已归档，[正式验收](../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#ledger-performance)未通过，继续阻断发布）。

## 2026-12-14 归档

- [网关蜜罐与命中记录](./changes/archive/2026/20261214-security-gateway-honeypot/README.md)（completed，双仓首次部署本机验收通过）。[当前页面行为](./current/security/access-protection/spec.md) · [现场待验](../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#gateway-honeypot)

- [主动登录使用当前公钥](./changes/archive/2026/20261204-packages-login-public-key-refresh/README.md)（completed，双端换钥及人工滑块验收通过）。[密码登录](./current/ingot-login/password-login/spec.md) · [网络请求](./current/packages/network-query/spec.md)

## 2026-12-15 归档

- [数据库敏感字段加密接入](./changes/archive/2026/20261214-security-data-crypto/README.md)（completed，首次部署开发基线）。[页面行为](./current/base/platform-capabilities/spec.md#社会化登录配置) · [现场待验](../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#data-crypto)

- [JWT 密钥管理](./changes/archive/2026/20261215-security-jwt-key-lifecycle/README.md)（completed，本机开发基线）。[页面行为](./current/security/jwt-key-management/spec.md) · [现场待验](../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#jwt-key-lifecycle)

## 2026-12-16 归档

- [前端独立容器交付与 HTTPS 入口](./changes/archive/2026/20261215-common-web-delivery/README.md)（completed，本机开发基线）。[双端入口](./current/ingot-login/password-login/spec.md#容器化-https-入口) · [现场待验](../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#web-delivery)

## 2026-12-22 归档

- [默认文件服务与平台文件中心](./changes/archive/2026/20261222-common-file-defaults/README.md)（completed，本机 DEV 与双站功能验收通过）。[当前基线](./current/common/file-center/README.md) · [验收记录](./changes/archive/2026/20261222-common-file-defaults/TASKS.md)
- [统一文件接入与平台文件中心](./changes/archive/2026/20261216-common-file-center/README.md)（completed，P1–P4 本机功能验收通过）。[当前基线](./current/common/file-center/README.md) · [正式验收](./changes/active/20261222-common-file-release-acceptance/TASKS.md)

## 当前活动变更

- [可选集中审计与 BFF 查询](./changes/active/20261223-common-central-audit/README.md)（validating）
- [平台操作审计与日志保留](./changes/active/20261222-common-platform-operation-audit/README.md)（validating，治理和文件查询入口、只读保留期限与策略变更明细）

- [文件启停反馈与头像刷新](./changes/active/20261222-common-file-status-feedback/README.md)（validating，修复回车漏提并重验可见图片）

- [文件列表与详情布局](./changes/active/20261222-common-file-detail-layout/README.md)（validating，调整文件名、操作列和详情内滚动）

- [文件策略保留期和只读提示](./changes/active/20261222-common-file-policy-guidance/README.md)（validating，解释回收站保留期与调整权限）

- [文件管理上传弹窗](./changes/active/20261222-common-file-multipart-availability/README.md)（validating，按分片可用性和用户选择查询未完成上传）

- [双宿主文件交互与发布验收](./changes/active/20261222-common-file-release-acceptance/README.md)（draft，承接文件中心正式性能、冻结制品及现场发布门禁，当前未放行）

- [目标环境发布验收](../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/README.md)继续active/draft并阻断发布，前端不另建平行后端契约。

- [飞书式内置帮助中心](./changes/active/20261103-common-help-center/README.md)（validating，2026-11-06 用户确认已交付范围验收通过，剩余平台静态资源鉴权、真实账号实操和业务截图）

- [IAM 历史前端调用清理](./changes/active/20261107-base-iam-legacy-cleanup/README.md)（validating，退役PMS调用子图已清理；目标环境/人工验收待办）

- [角色向导权限树滚动修复](./changes/active/20261107-org-role-permission-scroll/README.md)（validating，长树滚动与固定页脚修复，待实际环境复测）

## 2026-11-15 主变更归档

- [租户直接切换组织与持久会话账本](./changes/archive/2026/20261112-security-tenant-organization-switch/README.md)（completed；已更新current，F14功能安全收口；性能与目标发布仍独立阻断，未提交）。

- 当前基线：[组织切换](./current/org/organization-switch/README.md)、[浏览器会话上下文](./current/security/session-context/README.md)。
