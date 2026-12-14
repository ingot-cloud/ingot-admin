# 管理台 UI 体验规格

本文写已上线的跨页面呈现规则。共享组件契约见 [管理台 UI 基础设施](../../packages/admin-ui-foundation/spec.md)。接口声明见归档 [API.md](../../../changes/archive/2026/20260904-common-admin-ui-rollout/API.md)。

## 概述

platform、org、member、security 四个官方插件的业务页映射到 Overview / List / Split List / Settings / Detail / Tool。标准参考通讯录「成员管理」：`InPageFrame` contained + workspace、`InPageHeader` 取菜单名、列表筛选在表格 `#tools-start`（下拉 `InPicker`、查询无 label；条件多时用 `InFilterPanel`「筛选」浮层）、`InTable` compact + 字段设置 + `InTableActions`。业务接口与数据作用域保持；平台与安全页面的当前入口和精确权限以 [平台能力](../../base/platform-capabilities/spec.md) 为准。

## 范围

### In Scope

- 25 个官方插件 `IndexPage.vue` 及其私有组件的布局、筛选、表格、双栏、局部 Tab、抽屉与状态反馈
- 页面原型、滚动所有者、操作分层、稳定 `tableId`
- 组织成员列表按账号状态筛选 `enabled`

### Out of Scope

- 修改业务接口、权限码、路由、菜单或 canonical viewPath
- 重写 Query / 分页 / 表单提交业务逻辑
- 为对齐飞书采样新增无接口按钮（邀请成员、批量导入/导出等）

## 用户场景

### 场景 1：查询和操作列表

- **角色**：后台管理员
- **前置条件**：打开任意 List / Split List 页
- **步骤**：筛选、浏览表格、打开详情或主操作
- **预期结果**：页面头、筛选/工具栏、表头和分页固定；只有数据区滚动；权限与查询条件不变

### 场景 2：使用左树右表

- **角色**：组织或权限管理员
- **前置条件**：打开成员、授权、角色、字典等 Split List
- **步骤**：选择左树节点，折叠左栏，在右侧操作
- **预期结果**：左栏默认 260px 可折叠；选择上下文出现在表格 `#title`；窄窗口左栏可覆盖打开

### 场景 3：维护安全策略

- **角色**：安全管理员
- **前置条件**：打开访问防护、账号保护、凭证或会话页
- **步骤**：切换局部 Tab，编辑并保存
- **预期结果**：未访问 Tab 不发请求；独立保存语义不变；呈现使用 Settings 原型

## 页面原型

| 原型 | 框架 | 滚动 | 说明 |
|------|------|------|------|
| Overview | `InPageFrame mode="page"` | PageBody | Dashboard 摘要与快捷入口 |
| List | `contained` + `InSplitLayout`（可不启用左栏） | 表格数据区 | 筛选放 `#tools-start`，不要放 `#header` |
| Split List | `contained` + `left-collapsible` | 左树与右表独立 | `InPageHeader` 在 `InPageFrame` `#header` |
| Settings | `mode="page"`，`surface="workspace"`，局部 Tab 放 `InPageFrame` `#tabs` | PageBody | 安全策略；懒挂载不变；Tab 在滚动区外钉住，不进 `InPageHeader`；内容区白底 |
| Detail | `mode="page"`，`showBack`，`surface="workspace"` | PageBody | 应用详情；局部 Tab 同 Settings |
| Tool | `mode="page"` | PageBody | 二维码等单一任务 |

约定：

- 主标题取 `route.meta.title`，页面不硬编码菜单名
- Settings / Detail 的页内 Tab 放 `InPageFrame` `#tabs`，不要塞进 `InPageHeader`（会双横线），也不要放进滚动 body（会丢掉钉住）
- 表格 `#title` 只保留左树或局部上下文；人数用 `.in-table__count`
- 去掉 `@refresh`、`#toolbar`、`hide-setting`
- emit 使用 kebab-case（`node-click`）
- 宽度用 UnoCSS（如 `w-200px`），不用 `style="width: 200px"`
- 列表筛选：下拉用 `InPicker`（带 label、含「全部」、切换即查）；查询框无 label，占位「搜索…」，回车或清空即查。主搜索永远直出；其余条件 ≤ 2 个全部直出；≥ 3 个或含远程实体选择时，直出主搜索 + 至多 1 个高频项，其余进 `InFilterPanel`「筛选」浮层（不要叫「更多」，不要对话框/抽屉）。浮层可「重置」额外条件，不要搜索主按钮，也不要 `InFilterItem` + `InWithLabel`
- `#top` 只留给会改左树的上下文筛选；字典作用域放左栏（先限制类型树）
- `InTableAction.confirm` 后，handler 不再套一层 `Confirm`
- Toast 使用 `import { Message } from "@ingot/admin-core"`；官方插件不 auto-import `Message` 类，composable 可用 `useMessage()`

## 页面矩阵

| 插件 | 路径 | 原型 | 备注 |
|------|------|------|------|
| platform | `dashboard` | Overview | |
| platform | `admin/user` | List | `tableId` `platform-admin-user`；行内仅详情 |
| platform | `config/app/home` | List | `platform-config-app-home`；`#tools-start`：无 label 名称搜索（回车或清空即查）+ `InFilterPanel`（应用类型/状态 `InPicker`，切换即查）+ 字段设置 |
| platform | `config/app/detail` | Detail | `surface="workspace"`；Tab 在 `InPageFrame` `#tabs`；菜单/权限面板表格 `platform-config-app-detail-menu` / `-permission` |
| platform | `settings/dictionaries` | Split List | `platform-config-dict`；作用域在左栏；`#tools-end`：新建字典类型（描边 `primary`）+ 新建字典项（实心 `quick`）；`node-click` / `node-edit-click` |
| platform | `config/menu` | List | `platform-config-menu` |
| platform | `config/permission` | List | `platform-config-permission` |
| platform | `config/role` | List | `platform-config-role` |
| platform | `develop/client` | List | `platform-develop-client` |
| platform | `develop/id` | List | `platform-develop-id` |
| platform | `develop/qrcode` | Tool | 无装饰蓝条 |
| platform | `develop/social` | List | `platform-develop-social` |
| platform | `org/tenant` | List | |
| org | `contacts/user` | Split List | 标准页；`org-contacts-user`；左树默认展开企业根；见 REQ-003 |
| org | `contacts/auth` | Split List | `org-contacts-auth` |
| org | `contacts/role` | Split List | `org-contacts-role` |
| org | `contacts/dept` | List | 无左树；`InSplitLayout` 仅作工作面；`org-contacts-dept`；搜索部门名；工具栏批量删除 / 批量导入导出 / 新建部门；`tree-column="name"`；企业根节点勾选 `off`、无展开箭头；表头全选默认打开 |
| org | `contacts/structure` | List | 组织树浏览，无右表 |
| member | `user` | List | `member-user`；对齐平台用户操作分层 |
| member | `role` | List | `member-role` |
| member | `permission` | List | `member-permission` |
| security | `access-protection` | Settings | `surface="workspace"`；多 Tab 策略表；热更新提示不变 |
| security | `account-protection` | Settings | `surface="workspace"`；B/C 两个页级 Tab 独立保存 |
| security | `credential-policies` | Settings | `surface="workspace"` |
| security | `sessions` | Settings | `surface="workspace"`；`security-sessions` / `security-sessions-policy`；会话列表 `#tools-start`：搜索用户 ID + `InFilterPanel`（组织/客户端/登录 IP + 重置）+ 字段设置 |

通讯录各页是独立菜单路由，不使用页内路由 Tab。

## 功能需求

### REQ-001：原型与滚动一致性

系统 SHALL 为每个范围内页面指定唯一主要原型，并显式选择 `InPageFrame` page/contained，不得用页面根 `overflow: auto` 恢复整页滚动。

**验收标准：**

- [x] 25 个入口均使用共享组件组织，不复制顶栏/侧栏
- [x] List / Split List 使用 contained + workspace
- [x] 固定页面头；主标题来自菜单名；页内 Tab 在 `InPageFrame` `#tabs`，不进滚动区

### REQ-002：列表操作分层与字段偏好

系统 SHALL 用 `InTableActions` 与 `InTableColumnSetting` 承接列表操作和列显示，不在业务页复制同义实现。

**验收标准：**

- [x] 工具栏主操作 `kind: "quick"` + `icon: "ep:plus"` + `overflow: "never"`
- [x] 行内默认「详情」`kind: "detail"`；最多再一个高频 `quick`；其余进 `…`
- [x] 需要字段设置的表格有稳定 `tableId`；必选列不可隐藏
- [x] 列偏好不改变查询、导出、权限或缓存失效
- [x] 权限、禁用原因、确认文案和 handler 留在页面 / `useOps.ts`
- [x] 无选择时批量操作 `disabled` 并给出原因；只读/托管由 `disabled` + `disabledReason` 表达，不只靠隐藏

### REQ-003：通讯录成员管理（标准页）

通讯录「成员管理」SHALL 作为 List / Split List 的迁移标准。

**验收标准：**

- [x] `InPageFrame contained` + `surface="workspace"`；左栏可折叠，`persistence-key` 稳定
- [x] 姓名列 `InAvatar`；账号状态 `InAccountStatusTag`
- [x] `#tools-start`：账号状态 `InPicker`（全部 / 正常 / 已暂停）+ 字段设置；切换后立即按当前部门重查
- [x] 不传 `enabled` 表示全部，`true` 正常，`false` 已暂停；`filterParams` 保留布尔 `false`
- [x] 工具栏仅「添加成员」直出；不为对齐飞书新增无接口的邀请/批量按钮
- [x] 行内只出详情；暂停/恢复与删除进入更多；暂停/恢复只更新 `enabled`
- [x] 「共 N 人」在 `#title` 右侧 `.in-table__count`
- [x] 左栏部门树默认展开企业根，露出第一层级部门

### REQ-004：用户类列表对齐成员页

平台管理员用户与会员用户 SHALL 对齐成员页的状态展示与操作分层。

**验收标准：**

- [x] 姓名列 `InAvatar`；状态列 `InAccountStatusTag`
- [x] 行内只出详情；暂停/恢复、锁定/解锁、重置密码进入更多
- [x] 暂停/恢复走 Enable/Disable API，文案为「暂停账号 / 恢复账号」
- [x] 锁定原因表单为页面私有对话框（`lock-api` / `unlock-api`），不再使用行内 `AccountStatusEditButton`

### REQ-005：设置页与安全约束

安全域页面 SHALL 迁到 Settings 视觉，同时保留既有请求时机与写语义。

**验收标准：**

- [x] 未访问 Tab 不发请求
- [x] 访问防护：路径/分组互斥、字符串 ID、`/vc` 校验、热更新提示不变
- [x] 账号保护：B/C 两个页级 Tab 不合并提交；永久锁定仅 B 端；无权限只读
- [x] 会话：未满足 clientId/userId 时不请求；下线绑定 `sid`；GLOBAL 不可删除；`maxSessions=0` 显示「不限制」
- [x] 会话下线与 GLOBAL 删除的确认仍在原 `useOps`，避免 `InTableAction.confirm` 双重确认

### REQ-006：业务行为零回归

系统 SHALL 把本能力视为呈现层迁移，除 REQ-003 的 `enabled` 筛选外不改变业务行为。

**验收标准：**

- [x] 入口、路由与 canonical viewPath 符合当前能力基线；八页正式映射见平台能力规格
- [x] 分页、枚举、缓存失效和写操作参数不变
- [x] 应用删除的强制删除二次确认仍在 handler `catch`，不写入 `InTableAction.confirm`

### REQ-007：整页配置表单与安全页交互

系统 SHALL 使用 InFormContent 组织整页配置表单及混合页面中的配置 Tab。默认正文最大宽度 840px、工作区居中、窄容器收缩；页头和页级 Tab 保持工作区宽度，预览/编辑与操作区边界一致。普通字段两列、长文本整行，窄屏一列。列表、抽屉与局部表单沿用自身容器，业务页不复制限宽像素。

安全四页 MUST 仅请求激活且授权的面板，默认预览、显式编辑；取消恢复，失败留草稿，成功刷新所属数据并回到预览。写处理器复核精确权限，撤权后退出编辑。策略抽屉关闭编辑时确认草稿；固定密码只展示设置状态，会话详情保持只读。

账号 B/C 使用独立页级 Tab 和草稿；登录失败保护使用正文内四维度分段选择，有修改切换先确认，保存中禁止切换。访问防护六种列表的留白只计算一层，表头与枚举标签完整，四维护列表删除进入行内更多且只确认一次，取消不请求。

**验收标准：**

- [x] 凭证四类型、账号 B/C、登录失败与违规升级使用同一正文边界
- [x] 预览/编辑、草稿恢复、独立保存与激活请求符合各能力规格
- [x] 宽窄窗口、侧栏收起与明暗主题下按钮、字段和长文本均在容器内


## IAM 操作失败提示

IAM 编辑请求失败时显示一次用户可理解的对象与原因，保留已填表单。范围外和不存在的成员详情统一显示「成员不存在或不可访问」。内部异常使用固定中文提示，技术细节留在服务端日志。

## 非功能需求

- 颜色与间距走 `--in-*` Token 与 UnoCSS
- 图标操作具备 Tooltip 或可访问名称
- 小于 1024px 时筛选、树栏和表格可降级，关键操作仍可达

## 依赖与约束

- 共享组件来自 [管理台 UI 基础设施](../../packages/admin-ui-foundation/spec.md)
- 成员详情查看/编辑见 [详情查看/编辑标准](../../packages/detail-edit-pattern/spec.md)；通讯录部门详情同样接入该标准，头像固定且不可更换
- 访问防护 / 账号保护 / 会话管理的业务规则仍以各自 capability 为准

## 验收标准

- [x] 范围内页面按原型接入，成员管理为列表标准
- [x] 操作分层与 `tableId` 字段设置一致
- [x] 安全域懒请求与独立保存不变
- [x] 正式路由与精确权限符合平台能力基线，业务接口和数据作用域保持
