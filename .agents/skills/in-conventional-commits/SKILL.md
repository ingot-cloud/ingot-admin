---
name: in-conventional-commits
description: 为 ingot-admin 前端起草、改写或检查中文 Conventional Commits 提交信息，或执行明确要求的 Git 提交。
---

# 前端提交信息

按指定差异或当前变更起草。仅要文案时给出可直接使用的消息，不暂存、不提交。当前变更可用 `git status`、`git diff`、`git diff --cached` 区分，近期风格参考 `git log`。

## 格式

遵循 [Conventional Commits 1.0.0](https://www.conventionalcommits.org/zh-hans/v1.0.0/)。标题为 `type(scope)!: 中文说明`，scope 和 `!` 按需使用。英文冒号后一个空格，中文单行说明一件事及动机，最多 72 字，末尾无句号。不堆文件名或使用「提交xxx」、WIP 等占位标题。

- 按意图选一个小写类型，限 `feat`（新能力）、`fix`（修复）、`refactor`（重构或重命名）、`docs`（文档、规格、技能或 AGENTS）、`style`（纯格式）、`test`、`perf`、`build`（构建或依赖）、`ci`、`chore`（杂项维护）。
- 仅单一包、插件或领域可写 scope，如 `admin-core`、`org`、`specs`。跨目录省略，不用 `*`。
- 必要时空一行，用中文正文解释动机和影响。破坏性变更用 `!` 或尾注 `BREAKING CHANGE: <说明>`。关联事项用 `Refs: #123` 或 `Closes: #123`。

```text
fix(admin-core): 让表格与树的展开图标与行内容垂直对齐
```

## 执行提交

一次提交只含一个逻辑变更，规格、技能、AGENTS 等规范文档与业务代码分开提交。核对暂存差异，排除密钥、`.env` 和无关格式化改动。用 HEREDOC 传完整信息，禁止 `--no-verify`。提交后用 `git status` 核对。
