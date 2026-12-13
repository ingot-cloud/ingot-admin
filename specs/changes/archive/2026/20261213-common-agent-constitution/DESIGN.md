# 宪章修订方案

## 请求入口

插件的 @/ 指向自身 src。管理台业务插件从 @ingot/admin-core 具名导入 request，保留 XxxAPI 与显式 Promise<R<T>>。admin-core 内部可使用自身模块，auth-core 继续接收宿主注入的 Http。禁止插件另建 HTTP 客户端。

## 页面结构

业务路由入口使用 IndexPage.vue。列表页按 IndexPage.vue、table.ts、useOps.ts、components/ 组织。详情、配置表单等按实际交互拆分，省略无对应职责的文件。复用页面由所属插件提供，应用只装配自身需要的插件。

## 宪章符合性

仅替换「架构与代码组织」第 3、4 条，与原有别名和四件套的无条件要求存在差异，按独立修订条款办理。其余条款不变。既有页面无需迁移，无部署或接口兼容影响。
