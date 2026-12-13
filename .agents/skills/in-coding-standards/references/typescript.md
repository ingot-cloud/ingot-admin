# TypeScript 类型约定

## interface vs type

| 用途 | 选择 | 示例 |
|------|------|------|
| DTO/VO/实体 | `interface` | `MemberRecord`、`MemberCreateInput` |
| 联合类型 | `type` | [`ElTagType`](../../../../packages/admin-core/src/models/common.ts) |
| 工具/函数签名 | `type` | [`FetchPageAPIWithOptions<T, C>`](../../../../packages/admin-core/src/query/page-options.ts) |
| 枚举 | `enum`（string enum） | `StatusCode`、`CommonStatus` |

## 泛型默认值

```typescript
// ✅ Http 方法：默认 unknown 而非 any
get<T = unknown>(url: string, params?: Record<string, unknown>): Promise<R<T>>

// ❌ 新代码禁止
get<T = any>(url: string, params?: any): Promise<R<T>>
```

## 类型断言

```typescript
// ✅ 优先使用类型守卫处理可空值，仅在必要时断言
const el = document.getElementById("app");
if (el instanceof HTMLElement) {
  el.focus();
}

// ❌ 绕过类型检查
const componentSize = "default" as any;
defineExpose({} as any);
```

---

## 树组件回调

```typescript
import type Node from "element-plus/es/components/tree/src/model/node";

// ✅
const privateAllowDrag = (node: Node) => node.data.isGroup;

// ❌ 现有不良模式
const privateAllowDrag = (node: any) => node.data.isGroup;
```

## defineExpose

```typescript
// ✅ 声明暴露的类型
defineExpose<{ refresh: () => void }>({ refresh });

// ❌
defineExpose({} as any);
```

---

类型与 API 依照所属模块组织，业务 DTO、VO 放在插件 models 或已有公共模型包。枚举显示复用 `EnumExt` / `newEnumExt`。错误抛出 Error，避免字符串异常。
