# Vue 组件与状态

组件按 template、script setup、style 排列，使用 TypeScript。复杂组件声明名称与属性继承策略。模板事件监听遵循已有组件契约，新组件使用带类型的语义事件。列表与 Tab 的实际接线见 [平台应用页](../../../../plugins/platform/src/pages/iam/applications/IndexPage.vue)与 [useOps](../../../../plugins/platform/src/pages/iam/applications/useOps.ts)。

## 通用组件模板

下面用示例业务组件 `BizPagedList` 演示如何分离 props 和声明事件。

```vue
<script lang="ts" setup>
import type { BizPagedListProps } from "./props";
import { DefaultProps } from "./props";

defineOptions({
  name: "BizPagedList",
  inheritAttrs: false,
});

const props = withDefaults(defineProps<BizPagedListProps>(), DefaultProps);

const emits = defineEmits<{
  "size-change": [size: number];
  "current-change": [current: number];
  refresh: [];
}>();
</script>
```

### props 定义（props.ts）

```typescript
// ✅ 正确：interface + 具体类型
export interface InSelectProps {
  options: Array<{ label: string; value: string | number }>;
  placeholder?: string;
  disabled?: boolean;
}

// ❌ 错误：泛型里用构造函数类型
defineProps<{ title: String }>(); // String 是 JS 构造函数，不是 TS 类型

// ✅ 正确
defineProps<{ title?: string }>();
```

### defineModel

```vue
<script setup lang="ts">
const model = defineModel<string>();
// 或带默认值
const visible = defineModel<boolean>("visible", { default: false });
</script>
```

---

## emit 命名规范

| 场景 | 正确 | 错误 |
|------|------|------|
| 值变化 | `change` | `onChanged`、`on-changed` |
| 操作成功 | `success` | `onSuccess` |
| v-model | `update:modelValue` | `onUpdate` |
| 模板监听 | `@change="handler"` | `@onChanged="handler"` |

```typescript
// ✅ 带类型签名
const emits = defineEmits<{
  change: [value: string];
  success: [];
}>();

// ❌ 无类型字符串数组
const emits = defineEmits(["onChanged"]);
```

---

## Pinia Store

- 仅用 Setup Store：`defineStore("org.feature", () => { ... })`
- 持久化用 `persist: { storage, pick }` 配置
- **不同域的 store 导出名必须带域前缀**，禁止新增同名导出：
  - ✅ `useOrgDeptStore`（org 域）vs `useDeptStore`（platform 域）
  - ❌ 两个模块都导出 `useDeptStore`

### 持久化

App `src/stores/` 与 admin-core 共用 `createAdminPinia()` 上已安装的 persistedstate 插件，不要再 `createPinia`。未写 `persist` 的 store 不会落盘。Pinia id 使用 appCode 点分前缀（如 `{appCode}.foo`）。

### Store 边界

列表、详情、树和选项走 Query，不要用 Pinia 转发只读 API Promise。Pinia 只保留客户端 UI、权限和登录态。跨域导出名仍须带域前缀，禁止新增同名导出。

---

## 样式规范

### UnoCSS 优先

```vue
<!-- ✅ -->
<div flex flex-col gap-10px p-16px>
  <in-select class="w-160px" />
</div>

<!-- ❌ inline style -->
<in-select style="width: 160px" />
```

### PostCSS nesting + CSS 变量

```vue
<style lang="postcss" scoped>
.card {
  border: 1px solid var(--in-border-color);

  & .card-header {
    padding: 12px 16px;
    color: var(--in-text-color-primary);
  }
}
</style>
```

### 禁止

- `lang="scss"` / `lang="less"`
- 硬编码颜色值（应用 CSS 变量或 UnoCSS 语义类）

---

### 事件处理命名

```typescript
// ✅ 项目惯例：private 前缀
const privateOnConfirmClick = () => { /* ... */ };

// ❌ 无前缀或与 emit 混淆
const onConfirmClick = () => { /* ... */ };
const onChanged = (v: string) => emits("onChanged", v);
```
