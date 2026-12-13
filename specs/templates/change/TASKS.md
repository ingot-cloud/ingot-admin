# 任务：<feature>

<!-- 变更的功能名称 -->

> `[P]` 表示可与其他 `[P]` 任务并行执行。

## 准备

- [ ] 确认本 change README 状态为 `approved`（开工后改为 `implementing`）
- [ ] 按本次范围阅读已有的 `API.md` 和 `REQUIREMENTS.md`
- [ ] 阅读仓库根目录下的 `specs/CONSTITUTION.md`，按 `AGENTS.md` 选择通用和专项技能
- [ ] 确认 DESIGN.md 的页面路径与对接映射

## 实现

<!-- 按依赖顺序列出任务；复杂变更可拆到 phases/ -->

- [ ] 任务 1：...
- [ ] [P] 任务 2：...
- [ ] 任务 3：...

## 验证

- [ ] 满足 REQUIREMENTS.md 验收标准
- [ ] 有接口变更时确认对接行为与 API.md 一致
- [ ] 本地构建通过（`pnpm build:packages` + 相关 app build）
- [ ] 手动测试关键场景

## 收尾

- [ ] 核对 AGENTS.md、相关技能、示例和工程手册，记录影响及独立待验项
- [ ] 更新 `current/<domain>/<capability>/spec.md`（页面行为，不要合并整份 API.md）
- [ ] 在 capability README 记录变更 ID，有接口副本时链到归档后的 `API.md`
- [ ] README 状态改为 `completed`，将变更目录移至 `changes/archive/<year>/<change-id>/`
