---
name: in-coding-standards
description: 在 ingot-admin 编写或审查 Vue 3、TypeScript、Pinia、UnoCSS 代码时使用，涵盖平台和租户宿主、插件归属、页面注册、主题和共享包边界。
---

# 管理台通用编码规范

先核实[项目宪章](../../../specs/CONSTITUTION.md)、所属宿主和已有插件。改动涉及多个主题时组合使用以下参考。

| 任务 | 必读材料 |
| --- | --- |
| 新页面、菜单、静态路由、插件、主题或共享能力 | [架构与注册](references/architecture.md) |
| 组件、事件、样式、状态和持久化 | [Vue 与 Pinia](references/vue-conventions.md) |
| DTO、枚举、泛型、组件暴露类型 | [TypeScript](references/typescript.md) |
| 列表、表单、选择器、Tab、批量操作 | [in-ui](../in-ui/SKILL.md) |
| 业务 API、Query、上传、h2、身份切换 | [in-api](../in-api/SKILL.md) |
| 提交信息 | [in-conventional-commits](../in-conventional-commits/SKILL.md) |

## 编写与审查

- Vue 3 组合式 API，SFC 顺序 template → `<script setup lang="ts">` → style。文件 PascalCase，设计系统组件 `In*`，业务组件 `Biz*`。优先 `defineModel<T>()`，emit 用类型化 kebab-case 语义事件，内部处理函数用 private 前缀。依模块的 auto-import 配置决定导入。
- 列表页按入口、表头、useOps 和私有组件分工。文件超过 300 行时评估职责，优先拆出可独立验证的组件或 composable，不按行数硬拆。
- 新代码禁止 `any`、`as any`、松散比较、控制台调试输出、注释死代码和用 eslint-disable 掩盖未用参数。修改已有文件时只整理相关范围。英文标识符，中文注释、提示及 UI 文案。Prettier 双引号、分号、行宽 100。
- 布局优先 UnoCSS，主题值用 `var(--in-*)`，必要时用 PostCSS nesting，不新增 scss/less、硬编码主题色或重复的公共样式。
- API 时间点保持带偏移 ISO，使用 `@ingot/shared` 的 `formatDateTime` 本地展示，识别失败回退 Asia/Shanghai。DatePicker 使用 `parseInstantDate` 和 `toApiInstant`，未编辑值保留原精度。日期、日内时间、Duration、协议数字时间按[时间规范](../../../docs/time-contract.md)分别处理。

验证按 [AGENTS.md](../../../AGENTS.md#验证与报告)选择目标包和实际消费宿主。
