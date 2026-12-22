# 20261222-common-file-defaults · 默认文件服务与平台文件中心

> 状态：completed
> 完成日期：2026-12-22

新系统默认启用文件服务。平台一级「文件中心」按权限显示，业务图片、导出与导入私件分别按引用或任务授权。关联后端变更 `20261222-framework-file-defaults`。

[需求](./REQUIREMENTS.md) · [设计](./DESIGN.md) · [接口](./API.md) · [验收记录](./TASKS.md)

## 归档结论

- 实现提交 `bc246e3beb8f`，对应后端 `1232f2ece0b8`。脚手架和文档站构建修复分别为 `bec50f23493b`、`14c0b01f2538`。
- 更新 [文件中心](../../../../current/common/file-center/spec.md)、[IAM 管理](../../../../current/base/iam-management/spec.md)、[部门及成员](../../../../current/org/members-departments/spec.md)与[登录入口](../../../../current/ingot-login/password-login/spec.md)。[接口副本](./API.md)保留在本变更。
- 菜单、权限和文件操作按批准方案完成。联验补充了开发站 h2 公钥加载、预览端口和首页断言校正。静态演示仅展示头像首字，业务站仍按授权读取文件。
- 本次通过本机功能验收。TEST、PROD 仅更新本地模板，性能及现场交付继续由[独立发布验收](../../../active/20261222-common-file-release-acceptance/TASKS.md)跟踪。
