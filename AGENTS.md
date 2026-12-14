# Ingot 管理台工作流

在本仓库用 `git status --short --branch` 核对分支和改动，保留用户工作。分析、解释或审查保持只读。纯文档、技能和工具维护按影响直接验证。未明确要求提交时不创建 commit。

## 规格与实施

影响页面行为、路由、API 对接或共享包时先读[变更规格工作流](./specs/README.md)和[项目宪章](./specs/CONSTITUTION.md)。宪章修订须独立提案并在归档后更新。查 [current](./specs/current/) 已验收基线和 [active](./specs/changes/active/) 实际目录，按相关 change 的 README、TASKS、设计与最新验收记录确认状态和暂停条件，索引只作导航。

| 当前任务 | 可推进的范围 |
| --- | --- |
| 从 [inbox](./specs/inbox/README.md) 生成 change | 停在 `draft` 等用户确认。即使同一句要求「生成并实现」，此时也不改业务代码。 |
| 首次实施 | 须用户明确确认、状态为 `approved` 且 TASKS 可执行，开工转 `implementing`。 |
| 实施与续做 | 从本 change 的 REQUIREMENTS、API、DESIGN 取适用输入，不重读已清空的 inbox。核对基线、后端契约、源码和测试，遵守暂停条件，按批准范围继续并勾选 TASKS。偏离需求、设计或接口先更新 Spec 并经用户确认。 |
| 验收与归档 | 实现完成转 `validating`，只改测试和修复验收问题。核对 AGENTS、技能、示例与文档并记录结论。验收通过并合并代码后才更新 current 页面行为，链接归档接口副本，转 `completed` 按年份归档。未完成、取消或被替代的变更不得删除，结束跟踪时记明原因按 `cancelled` 归档。 |

## 按任务读技能

前端业务代码使用通用技能，再按实际改动选专项。只展开匹配的参考。

| 任务 | 入口 |
| --- | --- |
| 双宿主、插件与共享包归属、路由、主题、Vue、TypeScript、Pinia | [in-coding-standards](./.agents/skills/in-coding-standards/SKILL.md) |
| API、Query、PATCH、上传、h2、登录与组织切换 | [in-api](./.agents/skills/in-api/SKILL.md) |
| 列表与 Tab、配置表单、实体选择、勾选、导入导出 | [in-ui](./.agents/skills/in-ui/SKILL.md) |
| 起草、改写提交信息或按要求提交 | [in-conventional-commits](./.agents/skills/in-conventional-commits/SKILL.md) |

## 验证与报告

按 [package.json](./package.json) 和 [.node-version](./.node-version) 选择 Node、pnpm。全局 pnpm 版本不符时可用 `corepack pnpm`。变更任务可直接运行相关本地检查，修复本次引入的问题并复验。

- 文档和技能用 `pnpm check:docs`。代码静态检查用 `pnpm lint:check`，`pnpm lint` 会写文件。综合检查用 `pnpm check`。
- 首次构建先 `pnpm build:packages`。单插件执行目标包的 `type-check` 和 `test:unit`，例如 `pnpm --filter @ingot/org-plugin test:unit`。多插件用 `pnpm check:plugins`，依赖或装配变化加 `pnpm check:boundaries`。
- 共享变更验证相关包与消费者。根 `test:packages` 未包含 `@ingot/shared`，涉及共享工具或加密时单跑 `pnpm --filter @ingot/shared test:unit`。按受影响宿主执行 `pnpm build:admin`、`pnpm build:admin-platform`，验证实际路由、关键交互、明暗主题与窄屏。
- 受阻时换用范围内可行的方法，继续不受影响的任务。核对差异，报告实测结果、未测原因和待验项。性能、部署和发布条件仍需独立验证。
