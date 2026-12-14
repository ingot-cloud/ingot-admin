# 网关蜜罐命中记录

> 状态：validating

2026-12-14 双仓协作，变更 ID 为 `20261214-security-gateway-honeypot`。按用户确认的观察模式，在平台安全中心已有访问防护页增加只读命中记录。2026-12-14 用户批准前端实施。

## 输入来源与范围

- [接口副本](./API.md) 由同名[后端变更](../../../../../ingot/specs/changes/active/20261214-security-gateway-honeypot/README.md)的 API.md 代投递并移入。后端负责开关、命中、权限和查询。
- [需求](./REQUIREMENTS.md) 根据对话与接口整理。改动 security 插件和平台访问防护内置帮助，不改路由、登录、租户界面、策略管理和历史封禁。
- [设计](./DESIGN.md) · [任务](./TASKS.md) · [现行访问防护](../../../current/security/access-protection/spec.md)
- 依赖新权限和查询接口先就绪。实际环境、性能及发布条件仍由[发布专项](../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md)跟踪。

2026-12-14 用户委托本机验收，按首次部署验收，补齐平台使用帮助，结束时清理验收资源。

## 完成记录

2026-12-14 [本机功能验收](./VALIDATION.md)通过，临时资源已清理。[平台内置帮助](../../../../apps/admin-platform/src/help/articles/platform-access-protection.md)已补齐。按仓库规则，合并后再更新 current 并归档。功能提交 `f1f6b0a`，内置帮助提交 `38fb6ac`，尚未发布。
