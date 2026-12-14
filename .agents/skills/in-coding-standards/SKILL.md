---
name: in-coding-standards
description: 编写或审查 ingot-admin 的 Vue、TypeScript、Pinia 与样式代码，确定宿主、插件、主题和共享包归属。
---

# 管理台通用编码规范

按[项目宪章](../../../specs/CONSTITUTION.md)确定归属。租户 `apps/admin`、平台 `apps/admin-platform` 负责装配，业务页面归插件。插件间禁止互相依赖，无页面共享能力放 `packages/`，具体主题放 `themes/<id>/`。

| 改动 | 规则与参考 |
| --- | --- |
| 页面入口、路由、插件、主题与包边界 | [架构与注册](references/architecture.md)。菜单保存[页面注册键](../../../docs/menu-view-path.md)，列表页按入口、表头、useOps 与私有组件分工。 |
| 组件、事件、状态、持久化与样式 | [Vue 与 Pinia](references/vue-conventions.md)。按模块的 auto-import 配置导入。文件超过 300 行时评估职责，按可独立验证的组件或 composable 拆分，不按行数硬拆。 |
| DTO、枚举、泛型、组件暴露类型 | [TypeScript](references/typescript.md)。新代码禁止 `any`、`as any` 和松散比较。 |
| 时间展示、日期选择与提交 | [时间规范](../../../docs/time-contract.md)。时间点提交带偏移的 ISO，响应 UTC `Z`，未编辑值保留原精度。用 `@ingot/shared` 的 `formatDateTime` 本地展示，DatePicker 用 `parseInstantDate` 和 `toApiInstant`。 |
| 页面交互或服务端数据 | 交互查 [in-ui](../in-ui/SKILL.md)，请求与缓存查 [in-api](../in-api/SKILL.md)。 |

英文标识符，中文注释、提示和 UI 文案。沿用 [Prettier 配置](../../../.prettierrc.json)。禁止控制台调试输出、注释死代码或用 eslint-disable 掩盖未用参数。仅整理本次范围，按[验证与报告](../../../AGENTS.md#验证与报告)选择目标包和实际消费者。
