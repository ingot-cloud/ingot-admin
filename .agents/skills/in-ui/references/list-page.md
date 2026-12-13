# 列表与详情 Tab

列表页的 API 与缓存参考 [Query](../../in-api/references/query.md)，表单中的业务实体选择按[候选对话框](entity-picker-interactions.md)处理。

## 列表筛选

列表、双栏列表的筛选是默认统一标准，参考通讯录成员管理 / 部门管理 / 应用管理：

- 筛选放 `InTable` `#tools-start`（≤ 3 个条件全部直出；> 3 个只直出第一个，其余进 `InFilterPanel`「筛选」浮层 → 字段设置），不要用 `#header`，也不要再铺 `InFilterItem` + `InWithLabel`
- **下拉用 `InPicker`**：带 `label`（如「状态」），选项以「全部」为首项；`value: ""` 表示不传该条件；切换后立即重查。用 `withAllPickerOption` / `resolveStringPickerFilter` / `toStringPickerValue`（布尔条件用 `resolveBooleanPickerFilter`）
- **查询不要 label**：文本搜索用无 label 的 `el-input`，`placeholder` 写成「搜索部门名」这种，`:prefix-icon="Search"`，回车或清空即查；不要 `InWithLabel`，也不要单独的搜索主按钮
- **少的直出、多的进筛选浮层**：条件总数 ≤ 3 时全部直出（主搜索仍排第一）。条件总数 > 3 时只直出第一个（通常是主搜索），其余一律放 `InFilterPanel`。条件超过 3 个时，远程实体筛选也进浮层，不占用直出位。按钮文案是「筛选」（`aria-label="筛选条件"`），不要叫「更多」（那是 `InTableActions`），也不要用对话框或抽屉。有已生效额外条件时显示数量角标（不含第一个直出条件）。浮层内仍用 `InPicker` / 无 label 查询，切换或回车即查；底部可「重置」清空额外条件
- `InPicker` 只用于工具栏单选，不替代表单枚举 `InSelect`；远程列表筛选（`InPageSelect` / `TenantSelect`）不是枚举下拉，保持原控件
- `#top` 只留给会改左树的上下文筛选；字典作用域放左栏（先限制类型树），不要把普通列表查询放回去

## 列表取数

列表、选择器和树的取数是默认统一标准，禁止用大页码假装拿全量。

- **普通分页**：列表和远程选择器走服务端分页，默认 `pageSize`/`size` 为 20，翻页或「加载更多」再请求下一页。数据量不大也用正常分页，不要一次拉满。
- **大数据**：总量大或需要连续滚动时用游标（cursor / `nextToken`），不要靠加大页码或循环翻页拼全集。
- **树**：页面需要树形结构时，必须消费接口直接返回的树（如 `view=tree` 或独立 `/tree`）。禁止把平铺分页在前端按 `parentId` 组树，也禁止为组树把 `pageSize` 调到上限。
- **Tab 内表格**：详情抽屉等 Tab 里放 `InTable` 时，面板加 `fill`。Tab 内容区定高，工具栏/分页固定，只滚表体；不要让整个 Tab 跟着列表一起滚。
- **Tab 请求**：每个 Tab 可以有自己的接口，但打开页面或组件时只跑**当前激活** Tab。`useServerPaging` / `useQuery` / 手写 `onMounted` 的 `enabled` 必须绑当前 `tab`，或把取数放进对应 `InBizTabPanel` 内（面板默认 `lazy`，未激活不挂载）。默认 Tab 的请求可以在打开时发。禁止 `Promise.all` 或多个 paging 无条件同时 `enabled`。只用 `InBizTabsHeader`、没有 Panel 时同样按当前 header 值 gated。切走过的面板保持挂载，不要每次点回来都重打。
- **禁止**：`pageSize`/`size = 200`，或把接口允许的最大页（例如 IAM `MAX_SIZE=200`）当成「一次拿全量」的手段。
- **关联/绑定列表**：查询某 target 已绑定、已引用、已加入的记录（组成员、成员所属组、角色被授权对象等）必须走独立关联接口，例如 `GET /groups/{id}/members`。服务端按关联表过滤分页；前端翻页或「加载更多」。禁止把关系 ID 拼进父资源列表的 `ids`（或循环翻页）再查一遍。组有 100 人就传 100 个 ID 是错误用法。
- **少量回显**：表单里已经拿在手里的少量 ID（标签、单行选择）才允许用 `ids` 换名称；没有关联接口、且数量不是列表规模时才用，不得当成列表。

## 示例

### 详情 Tab 内表格

`InBizTabPanel` 放 `InTable` 时加 `fill`：内容区定高，只滚表体。表单 Tab 不要加，继续由面板滚动。

```vue
<in-biz-tab-panel title="基本信息" name="base">
  <in-form :editing="editing">...</in-form>
</in-biz-tab-panel>
<in-biz-tab-panel title="菜单" name="menus" :editable="false" fill>
  <in-table ... />
</in-biz-tab-panel>
```

### Tab 仅激活时请求

多 Tab 打开时只请求当前 Tab。父级同时声明多个 `useServerPaging` 时，`enabled` 必须绑当前 `tab`：

```ts
export const useOps = (tab: MaybeRefOrGetter<string>) => {
  const tabEnabled = (name: string) => () => toValue(tab) === name;
  const roles = useServerPaging({ queryOptions: RolePageQueryOptions, enabled: tabEnabled("roles") });
  const assignments = useServerPaging({
    queryOptions: AssignmentPageQueryOptions,
    enabled: tabEnabled("assignments"),
  });
  return { roles, assignments };
};
```

或把取数放进对应 `InBizTabPanel` 内（默认 `lazy`）。禁止打开时 `Promise.all` 预拉兄弟 Tab。

### 筛选示例

```vue
<template #tools-start>
  <el-input
    v-model="nameFilter"
    class="w-200px!"
    clearable
    placeholder="搜索应用名"
    :prefix-icon="Search"
    @keyup.enter="privateOnSearch"
    @clear="privateOnSearch"
  />
  <in-picker v-model="statusFilter" label="状态" :options="statusFilterOptions" />
  <in-table-column-setting
    :headers="tableHeaders"
    :table-id="TABLE_ID"
    @change="privateOnColumnChange"
  />
</template>
```

条件总数 > 3 个时只直出第一个（通常是主搜索），其余进浮层；远程实体选择也进浮层，不占用直出位：

```vue
<template #tools-start>
  <el-input
    v-model="userId"
    class="w-200px!"
    clearable
    placeholder="搜索用户 ID"
    :prefix-icon="Search"
    @keyup.enter="privateOnSearch"
    @clear="privateOnSearch"
  />
  <in-filter-panel :active-count="extraFilterCount">
    <TenantSelect v-model="tenantId" />
    <el-input
      v-model="ipAddress"
      clearable
      placeholder="搜索登录 IP"
      :prefix-icon="Search"
      @keyup.enter="privateOnSearch"
      @clear="privateOnSearch"
    />
    <template #footer>
      <in-button @click="privateOnResetExtra">重置</in-button>
    </template>
  </in-filter-panel>
  <in-table-column-setting
    :headers="tableHeaders"
    :table-id="TABLE_ID"
    @change="privateOnColumnChange"
  />
</template>
```
