# TypeScript 类型约定

| 场景 | 选择 |
| --- | --- |
| DTO、VO、实体 | 用 `interface`，放所属插件 models 或已有公共模型包。 |
| 联合类型、工具类型、函数签名 | 用 `type`，参考 [ElTagType](../../../../packages/admin-core/src/models/common.ts) 和 [FetchPageAPIWithOptions](../../../../packages/admin-core/src/query/page-options.ts)。 |
| 枚举 | 使用字符串枚举，显示复用 `EnumExt` / `newEnumExt`，参考 [CommonStatus](../../../../packages/admin-core/src/models/enums/commonEnums.ts)。 |

- 泛型缺省用 `unknown`，如 `get<T = unknown>(url: string, params?: Record<string, unknown>): Promise<R<T>>`。优先用类型守卫收窄可空值，只在必要时断言，不用 `as any` 绕过检查。抛出 `Error`，避免抛字符串。
- 组件回调沿用库类型，如 Element Plus 树组件的 `AllowDragFunction`。用 `defineExpose` 声明实际暴露的签名，参照[共享角色详情](../../../../plugins/platform/src/pages/iam/shared-roles/components/SharedRoleDetailDrawer.vue)的 `show(id: string)`。
