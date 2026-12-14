# 访问防护只读面板

## 页面与权限

沿用平台 `security.access.protection` 和 `/security/access-protection`，在 plugins/security/src/pages/access-protection 增加「蜜罐命中」一级 Tab。扩展 SecurityAction、AccessProtectionTabEnum 与 IndexPage.vue 的 useSecurityTabs 权限映射，复用 visitedTabs 及 useActiveSecurityRead。菜单 ANY 新增独立操作，由 IAM 提供。禁止用原封禁权限代替。

## 读取与展示

按[接口副本](./API.md)在插件 models、api/security 实现专用类型、API 与 Query。使用 @ingot/admin-core 具名 request、静默可取消读取、独立资源键及身份和游标快照。只有在授权且激活时取当前页。前进使用服务端游标，后退用已访问的游标栈，刷新回第一页并重新请求。导航期间避免重复操作。切走保留页，身份改变、撤权清理旧数据和游标，迟到结果不回填。

独立组件与 table/ 列定义复用现行 InTable 布局。入口显示「平台」或「租户」，缺失内容显示占位，时间用 formatDateTime，文本转义，路径不做可访问链接。表体内部滚动，翻页控件固定。无自动轮询、规则入口、导出和行操作。

## 宪章符合性与兼容

平台宿主只负责装配，沿用插件边界、现有可见性机制、Query 与主题变量，不新增包、路由或客户端。按首次部署联调，使用同版本的 IAM、Security、Gateway 与管理台。平台访问防护的内置帮助说明蜜罐用途、操作与常见问题。登录公钥刷新、帮助中心及其他活动变更独立验收。
