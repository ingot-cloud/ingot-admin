# 平台操作审计与日志保留

> 状态：validating

## 元数据

- Change ID：`20261222-common-platform-operation-audit`
- 领域：common、platform
- 负责人：工作区维护者
- 创建日期：2026-12-22
- 目标发布日期：TBD
- 协作模式：一人全栈，关联 [20261222-framework-platform-operation-audit](../../../../../ingot/specs/changes/active/20261222-framework-platform-operation-audit/README.md)

## 目标与范围

整合平台授权与文件日志查询入口，展示服务端生效期限与策略变更摘要，保留文件列表入口和文件详情。不改变租户授权、安全事件、既有路由和权限分配，不执行线上清库。

## 确认与工件

用户确认先提交现有工作，再按统一查询和分级保留方案继续。2026-12-22 补充确认归档后默认再留 180 天，后端 Nacos 可配置，前端只读。

[需求](./REQUIREMENTS.md) · [设计](./DESIGN.md) · [接口](./API.md) · [任务](./TASKS.md)
