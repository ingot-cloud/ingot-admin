# 宿主、插件与页面注册

对照[开发模式](../../../../docs/development-model.md)选择归属。

| 入口 | 装配范围 |
| --- | --- |
| [租户后台](../../../../apps/admin/src/plugins.ts) | org、同源登录和组织切换、租户帮助 |
| [平台后台](../../../../apps/admin-platform/src/plugins.ts) | platform、security、member、同源登录及平台帮助 |
| [开发者中心](../../../../apps/dev-portal/) | 文档、示例与脚手架 |

- App 负责启动、品牌、环境、装配和部署专属扩展。公共业务页面、API、models 和状态放所属插件。插件内 `@/` 指向该插件的 src。App 本地扩展沿用 app-plugin 扫描，新增全局业务组件用 Biz 前缀。
- 依赖方向为 App → 插件、主题、共享包，插件和主题 → 共享包。官方插件不互相 import，不反向依赖 App。无页面共享能力放在职责合适的 packages，至少两个插件实际使用的业务公共能力才进 admin-common。包间依赖无环。正式[主题](../../../../docs/theme-development.md)放 `themes/<id>/`，不得依赖插件或其他具体主题。
- 启用或裁剪插件时同时核对目标宿主 package.json、src/plugins.ts 与后端应用菜单，避免把平台插件挂到租户端。检查 `pnpm check:boundaries` 和对应宿主构建。插件工程配置见[插件开发](../../../../docs/plugin-development.md)。

## 从页面到菜单

1. 业务页面入口放在插件 `src/pages/` 的 `IndexPage.vue`。多个独立页面按目录分别组织。列表用 table.ts 定义表头，useOps.ts 管理分页与筛选，components/ 放私有组件。纯表单和详情按需拆分，多个页面共用的组件上提到模块层。
2. 插件通过 `definePluginPages` 的 modules、sourceRoot 和 canonicalPrefix 生成[注册键](../../../../docs/menu-view-path.md)。例如[平台字典](../../../../plugins/platform/src/pages/settings/dictionaries/IndexPage.vue)的键是 `platform.settings.dictionaries`，浏览器路径为 `/platform/settings/dictionaries`。菜单 viewPath 保存键，禁止保存源码路径或从 URL 拼接。检查注册键冲突、菜单权限和深链刷新。
3. 非菜单的插件业务页可在插件中用 `defineStaticMenus` 注册隐藏入口，见[组织工作簿](../../../../plugins/org/src/plugin.ts)。公共框架路由留在 admin-core，业务插件不得向 core 反向引入页面。隐藏不代表授权。
4. 参考[平台应用列表](../../../../plugins/platform/src/pages/iam/applications/)和[成员导入导出页](../../../../plugins/org/src/pages/iam/members/workbook/)。动态菜单图标还需核对[离线资源](../../../../docs/icons.md)。
