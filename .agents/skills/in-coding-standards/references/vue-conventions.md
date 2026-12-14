# Vue 组件与状态

## 组件与事件

Vue 3 组合式 API，SFC 按 template、`<script setup lang="ts">`、style 排列。文件用 PascalCase，设计系统组件用 `In*`，业务组件用 `Biz*`。复杂组件声明名称与属性继承策略。

- props 用具体类型（如 `string`），可在 `props.ts` 拆出 interface 和默认值。双向绑定优先 `defineModel<T>()`，具名模型如 `defineModel<boolean>("visible", { default: false })`。
- 新事件用带类型的 kebab-case 语义名，如 `change`、`success`、`size-change`。保留 v-model 的 `update:modelValue` 及已有组件的监听契约。内部处理函数用 `private` 前缀，避免把 `onChanged` 当成新事件名。
- 参照 [InPageHeader](../../../../packages/admin-core/src/components/InPageHeader.vue) 的 `privateOnBack` 与 `back`。父组件用 `@back` 监听。

```ts
const emit = defineEmits<{
  "size-change": [size: number];
  refresh: [];
}>();

const privateOnSizeChange = (size: number) => emit("size-change", size);
```

## Pinia 与持久化

- Pinia 只保留客户端 UI、权限和登录态。列表、详情、树和选项用 [Query](../../in-api/references/query.md)，不通过 Store 转发只读 API Promise。
- 仅用 Setup Store。id 以 appCode 加点开头，如 `defineStore("org.feature", () => { ... })`。跨域导出名带域前缀，如 `useOrgDeptStore`，避免与平台同名。
- App 与 admin-core 共用 [createAdminPinia](../../../../packages/admin-core/src/stores/index.ts) 注册的持久化插件，不另建 Pinia。用 `persist: { storage, pick }` 选择持久化内容，未配置的 Store 不落盘。

## 样式

布局优先 UnoCSS，如 `class="w-160px"`。主题值用 `var(--in-*)` 或语义类，必要时用 scoped PostCSS nesting。禁止新增 scss/less、硬编码主题色或重复公共样式。
