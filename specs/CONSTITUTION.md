# ingot-admin 项目宪章（CONSTITUTION）

本文档定义 ingot-admin monorepo 的**不可协商原则**。所有 `specs/changes/` 的设计与实现必须符合本宪章。

详细编码规范见：[in-coding-standards](../.agents/skills/in-coding-standards/SKILL.md)

## 技术栈

- Vue 3 + `<script setup>` + TypeScript（strict）
- Pinia、UnoCSS、Element Plus
- pnpm workspace monorepo
- Vite 构建

## 不可协商原则

### 架构与代码组织

1. **Monorepo 边界**：跨 app / 插件复用的无页面公共逻辑必须放在 `packages/`，禁止在 `apps/` 或官方插件之间复制。具体视觉主题放在 `themes/`，不要把主题包当作普通共享包塞进 `packages/`
2. **四类目录**：`apps/` 是可运行 composition root；`plugins/` 是不可独立运行的业务源码插件；`themes/` 是无业务页面的视觉主题包；`packages/` 是无页面公共抽象。依赖只允许 `apps → plugins/themes/packages`、`plugins → packages`、`themes → packages`；官方插件不得互相依赖，主题不得依赖 App、插件或另一具体主题
3. **页面结构**：业务路由入口用 `IndexPage.vue`。列表页按 `IndexPage.vue` + `table.ts` + `useOps.ts` + `components/` 分工。详情页、配置表单等按实际职责拆分，不建空占位文件
4. **API 层**：函数命名 `XxxAPI`，显式 `Promise<R<T>>`，管理台业务插件统一 `import { request } from "@ingot/admin-core"`，禁止另建客户端。admin-core 内部可用自身模块，auth-core 复用宿主注入的 Http
5. **目录语义**：业务页面在插件 `pages/`（非 `views/`）；官方 admin 不复制业务实现；API 按业务域拆分

### 代码质量

1. **类型安全**：新代码禁止 `any`、`as any`；使用 `===` / `!==`
2. **清洁代码**：禁止 `console.log`、注释掉的死代码
3. **组件约定**：组合式 API + `<script setup lang="ts">`；设计系统组件 `In*`，业务组件 `Biz*`
4. **事件命名**：emit 使用 kebab-case 语义名（`change`、`success`），带类型签名

### 样式

1. **UnoCSS 优先**：使用原子类；禁止 scss/less（遗留代码除外）
2. **响应式**：支持多种设备尺寸

### 变更流程

1. **输入先行**：先有 inbox 投递或已生成的 change（接口和/或需求）；change-id 与目录由 Agent 创建
2. **施工门禁**：active change 状态为 `approved` 之后才能改业务代码；偏离已批准设计时先更新 spec 并重新确认
3. **真相单一**：`current/` 只反映已上线的页面行为；接口副本留在 change 的 `API.md`，不在 current 维护平行契约；实施期间不提前改 current
4. **可追溯**：完成的变更归档至 `changes/archive/<year>/`，保留完整 artifact 集；取消的 change 不得删除，记原因后归档

### 构建与依赖

1. **首次构建**：新 clone 后须先 `pnpm build:packages` 再启动开发服务器；有正式主题时 `build` / `build:admin` 会在 packages 之后构建 themes
2. **包管理**：统一使用 pnpm，遵循 workspace 协议

## 符合性检查

在 `DESIGN.md` 中填写「宪章符合性」章节，确认本变更不违反上述原则。若有例外，须明确记录理由与范围。

## 修订

本宪章修订须通过独立变更提案，归档后更新本文档。

- 2026-12-13 依据[已归档的独立提案](./changes/archive/2026/20261213-common-agent-constitution/README.md)修订页面结构和插件请求入口。
