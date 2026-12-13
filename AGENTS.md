# Ingot 管理台工作流

先确认分支、工作区及影响范围。只分析、解释或审查时保持只读。纯文档、技能和工具按影响验证。宪章修订须独立提案并在归档后更新。影响页面行为、路由、API 对接或共享包的改动遵循[变更规格工作流](./specs/README.md)。

## 规格与实施

1. 先读工作流和[项目宪章](./specs/CONSTITUTION.md)，检索 [current](./specs/current/) 与 [active](./specs/changes/active/) 的实际目录。检查目标 change 的 README、TASKS、相关设计、验收记录和暂停条件，索引只作导航。
2. 根据 [inbox](./specs/inbox/README.md) 生成 change 后停在 `draft`。即使同一句话要求「根据 inbox 生成并实现」，仍等用户确认，不能改业务代码。
3. 首次开工须用户明确确认、状态为 `approved` 且 TASKS 可执行，开工转 `implementing`。续做按已批准范围和剩余任务推进。需求和接口输入以本 change 中适用的 REQUIREMENTS、API、DESIGN 为准，不重读已清空的 inbox。仍需核对相关源码、基线、后端契约、技能和测试。
4. 实施中同步勾选 TASKS，不提前修改 current。偏离批准的设计、需求或接口时先更新 Spec 并经用户确认。完成后转 `validating`，此阶段只改测试和修复验收问题。
5. 验收时核对 AGENTS、技能、示例和文档的影响。按工作流更新 current 页面行为、链接归档接口副本，再转 `completed` 按年份归档。未完成、取消或被替代的变更不得删除，记录原因后按 `cancelled` 归档。独立的性能、部署和发布条件仍需单独验证。

## 按任务读技能

| 任务 | 必读入口 |
| --- | --- |
| 所有前端业务代码、架构归属、路由、Vue、TypeScript、Pinia | [in-coding-standards](./.agents/skills/in-coding-standards/SKILL.md) |
| API、Query、PATCH、上传、h2、登录与组织切换 | [in-api](./.agents/skills/in-api/SKILL.md) |
| 页面布局、列表与 Tab、实体选择、勾选、导入导出 | [in-ui](./.agents/skills/in-ui/SKILL.md) |
| 起草、创建或改写提交信息 | [in-conventional-commits](./.agents/skills/in-conventional-commits/SKILL.md) |

通用与专项规则按实际改动组合使用。已验收行为查 current，本次范围查批准的 change，工程写法查技能与指南。发现差异先核实适用域、后端契约与真实实现。未明确要求提交时不创建 commit。

## 编码门禁

- [双宿主](./docs/development-model.md)分别为租户 `apps/admin`、平台 `apps/admin-platform`。业务页面归插件，宿主负责装配。插件间禁止互相依赖，公共能力放 `packages/`，具体主题放 `themes/<id>/`。菜单使用[页面注册键](./docs/menu-view-path.md)。
- 插件通过 `@ingot/admin-core` 的 request 请求，按字段契约处理清空，按标记接口使用 h2。[时间点](./docs/time-contract.md)保存带偏移 ISO，响应 UTC Z，当地展示。整页配置表单及混合页的配置 Tab 使用 [InFormContent](./docs/form-page-layout.md)。

## 验证与报告

- 按 [package.json](./package.json) 与 `.node-version` 使用 Node、pnpm。首次构建先 `pnpm build:packages`。单插件运行对应包的 `type-check`、`test:unit`，例如 `pnpm --filter @ingot/org-plugin test:unit`。多插件运行 `pnpm check:plugins`，依赖或装配变化运行 `pnpm check:boundaries`。
- 共享变更验证相关包与消费者。根 `test:packages` 未包含 `@ingot/shared`，涉及共享工具或加密时单跑 `pnpm --filter @ingot/shared test:unit`。影响宿主时按范围执行 `pnpm build:admin`、`pnpm build:admin-platform`，验证实际路由、关键交互、明暗主题与窄屏。
- 文档和技能运行 `pnpm check:docs`。只检查格式用 `pnpm lint:check`，`pnpm lint` 会写文件。综合检查用 `pnpm check`。报告实际检查、结果、未执行原因和待人工验收项。
