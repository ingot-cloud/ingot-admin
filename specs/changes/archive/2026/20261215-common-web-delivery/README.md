# 前端独立容器交付与 HTTPS 入口管理

> 状态：completed

## 目标与范围

2026-12-15 · 20261215-common-web-delivery · 管理台提供可独立构建的双宿主镜像、代理模板、前端制品与 GitLab 作业。关联后端 [20261215-framework-web-delivery](../../../../../../ingot/specs/changes/archive/2026/20261215-framework-web-delivery/README.md)。输入来自本次多轮方案确认，无 inbox 投递，无业务 API 变更。

## 工件

[需求](./REQUIREMENTS.md) · [设计](./DESIGN.md) · [任务](./TASKS.md)

## 执行记录

用户已明确同意双仓八阶段方案并要求开始实施，优先验证 STANDALONE。GitLab Runner、nginx-proxy、EXTERNAL 实机验证本轮免验。禁止影响现有部署，隔离资源验证后清理。生产验收、实际签发系统及正式性能仍须现场确认。

用户确认调整双仓边界并实施。前端独立交付证书和入口工具，后端可选联合组装并维护 Gateway、BFF 和 Nacos 注册。沿用既有隔离验证和 P2 范围。

用户确认启动工具容器化。沿用关联变更，前端负责运维镜像和 Shell，后端适配前端清单与联合交付。

## 归档结论

2026-12-16 用户确认本轮开发与本机验收完成，授权归档、提交与推送。前端实现 `d04d414b60` 已进入 `main`，后端配套实现 `a2216483a2`。更新[双端登录入口基线](../../../../current/ingot-login/password-login/spec.md#容器化-https-入口)，沿用既有登录接口。

经用户确认，证书和 HTTPS 入口工具由前端独立交付。最终使用第 3 版清单，Python 及其依赖已移入运维镜像，取代中间版本的宿主机虚拟环境。目标机使用 Docker、Compose 和系统 Bash 基础命令。应用的 `build-web.sh` 改为按站点打包，旧自动推送流程须改用显式 `pnpm web:push`。详见[打包与 CI](../../../../../deploy/README.md)及[站点操作手册](../../../../../deploy/web/README.md)。

[本机记录](./TASKS.md)区分六服务真实业务联调与运维镜像改造后的模拟网关复验。未执行正式发布，现场验证交由[目标环境验收](../../../../../../ingot/specs/changes/active/20261031-security-same-origin-release-acceptance/TASKS.md#web-delivery)继续跟踪。
