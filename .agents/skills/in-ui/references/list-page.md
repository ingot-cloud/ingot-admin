# 列表与详情 Tab

## 列表筛选

普通列表和双栏列表都用 `InTable` 的 `#tools-start`，按主搜索、其他筛选、字段设置排列。不要用 `#header`、`InFilterItem` 或 `InWithLabel`。只有影响左树的上下文条件放 `#top`，例如字典作用域放左栏。

- 主搜索始终排第一。无远程实体选择且条件总数不超过 3 个时默认全部显示。超过 3 个或含远程实体选择时，默认只显示主搜索，其余放入 [InFilterPanel](../../../../packages/admin-core/src/components/table/InFilterPanel.vue)。此时[页面基线](../../../../specs/current/common/admin-ui-experience/spec.md)允许在主搜索旁再保留一个高频项，按已有页面约定和批准的设计决定。
- 浮层按钮为「筛选」，`aria-label="筛选条件"`。不要改成「更多」、对话框或抽屉。`active-count` 只统计已生效的浮层条件，「重置」只清空额外条件。参照[在线会话](../../../../plugins/security/src/pages/sessions/components/SessionListPanel.vue)，主搜索为用户 ID，组织、客户端和登录 IP 在浮层内。
- 文本查询用无 label 的 `el-input`，带 `:prefix-icon="Search"` 和「搜索部门名」等具体占位，回车或清空即查，不加搜索主按钮。
- 工具栏枚举单选用带 label 的 `InPicker`，首项「全部」值为 `""`，提交时省略该条件，切换即查。用[筛选工具](../../../../packages/admin-core/src/components/select/pickerFilter.ts)中的 `withAllPickerOption`、`toStringPickerValue`、`resolveStringPickerFilter` 或 `resolveBooleanPickerFilter`。
- 远程列表筛选保留 `InPageSelect` 或 `TenantSelect`。表单枚举用 `InSelect`，业务实体录入用[候选对话框](entity-picker-interactions.md)。

## 列表取数

遵循 [Query 约定](../../in-api/references/query.md)。列表和远程选择器默认每页 20 条，翻页或加载更多时才取下一页。大数据或连续滚动用游标（cursor / `nextToken`），不要用最大页（如 200）或循环翻页拼全集。

| 数据 | 接口与边界 |
| --- | --- |
| 层级树 | 消费 `view=tree` 或独立 `/tree` 等服务端树，不从平铺分页按 parentId 组树。 |
| 已绑定、已引用、已加入的记录 | 走独立关联分页，例如 `GET /groups/{id}/members`。禁止拼接关系 ID 查询父资源列表。 |
| 表单少量已知 ID 回显 | 没有关联接口且只需换取少量名称时才用 `ids`。 |

## 详情 Tab

- 对照[应用详情](../../../../plugins/platform/src/pages/iam/applications/components/DetailDrawer.vue)。表格面板加 `fill`，内容区定高，工具栏和分页固定，只滚表体。表单面板不加 `fill`，由面板滚动。
- 打开时只请求当前 Tab，禁止 `Promise.all` 预取兄弟 Tab。[InBizTabPanel](../../../../packages/admin-core/src/components/tabs/InBizTabPanel.vue) 默认懒挂载，切走后仍保留。把首次取数放在面板内，避免切回时无条件重取。
- 父级并列声明 `useServerPaging`、`useQuery` 或仅用 `InBizTabsHeader` 时，参考[租户授权页](../../../../plugins/org/src/pages/iam/authorization/useOps.ts)把当前 Tab、可用状态和操作权限一并纳入 `enabled`。手写挂载请求也要检查当前 Tab。
