# 首次构建流程

本文档说明如何首次设置和启动 Ingot Admin。架构说明见 [开发模式](./development-model.md)。

## 前置要求

- **Node.js**: `>=22.17.0 <23`
- **pnpm**: `10.12.4`

## 快速开始

### 1. 克隆项目

```bash
git clone <repository-url>
cd ingot-admin
```

### 2. 安装依赖

```bash
pnpm install
```

### 3. 构建基础包

首次运行前必须构建 `packages/`：

```bash
pnpm build:packages
```

有正式主题包时，`pnpm build:admin` 会在 packages 之后构建 `themes/`；目录为空则跳过。

应用依赖 packages 的 `dist` 类型声明。未构建时会出现：

```
error TS2307: Cannot find module '@ingot/shared' or its corresponding type declarations.
```

开发时修改 packages 可用：

```bash
pnpm dev:admin-with-shared
```

### 4. 启动后台与登录

使用 `.node-version` 指定的 Node 22.17.0。在同级后端 ingot 仓库按 `services-env/README.md` 的「DEV 文件入口」完成准备。首次执行 `python3 -B services-env/dev_file.py prepare`，将私有配置加入本机 overrides，核对 Setup、数据库、Nacos 及当前审计模式下启用的服务（CENTRAL 另含 ingot-audit）后执行 `python3 -B services-env/dev_file.py start`。已有环境复用原材料和 `ingot-dev-file-edge` 容器。

首次 Setup、切换实例或轮换清单根及最低世代后，先在后端仓库执行 `./gradlew ingotCheckDev`，再执行 `python3 -B services-env/dev_file.py trust`，然后重启两个开发服务器。该命令从本机已核对的 DEV 快照导出公开验签根和最低世代到 `~/.ingot/file-dev/web/h2-public.txt`。登录加密依赖此文件，缺失或错用其他实例的根会导致启动或验签失败。前端无需读取服务端密钥。详见[清单验签](./envelope-crypto.md#清单)。

两个 Vite 开发服务器从 `~/.ingot/file-dev/web` 读取 web.crt 和 web.key。按开发机策略核验公开根证书 `~/.ingot/file-dev/edge/ca.crt`，证书和密钥均不入库。构建、单测和预览无需本机私钥。开发模式的 `/api/file` 和 `/files` 保留浏览器 Host，优先转到回环 5590，可由启动进程的 `INGOT_FILE_EDGE` 指向自己的受控开发入口。普通 `/api` 仍到 Gateway 7980。入口异常时文件请求失败，禁止切回直链。

业务图片在本地预览，保存时提交上传标识，读取时使用 FileRef。平台「文件中心」是独立一级目录，按授权展示子页，分享关闭时隐藏分享管理。既有 `/platform/settings/file*` 收藏地址仍可用。成员及部门导入仍使用业务接口，原件与错误报告不出现在文件目录。

本机 DEV 只有租户和平台两个 `*.localhost` 入口，与 Nacos `in-bff-apps.yml` 注册的 origin 一致。登录与管理页共用各自的主机和端口，浏览器直接回环，不必写 `/etc/hosts`。

租户管理台（https://tenant.localhost:5798），登录位于同一入口 `/login/`：

```bash
pnpm dev:admin
```

平台管理台（https://platform.localhost:5799），登录位于同一入口 `/login/`：

```bash
pnpm dev:admin-platform
```

`pnpm dev` 会并行启动上述两个应用。请用上述 `*.localhost` 打开，不要用光杆 `localhost:端口`。租户后台是 `apps/admin`（auth/org），平台后台是 `apps/admin-platform`（auth/platform/security/member）。App 用户管理由平台 IAM 目录和 Member 服务共同提供。裁剪方式见 [App 开发](./app-development.md)。登录链路见后端 `docs/modules/authorization-server/BFF-AUTH-FLOW.md`。

### 5. 生产构建

```bash
pnpm build:admin
pnpm build:admin-platform
pnpm build
```

插件没有独立 production build，由 App 构建时编译选中的源码。

## 常见问题

### 找不到 `@ingot/shared`

先执行 `pnpm build:packages` 或 `pnpm build:shared`。

### 改了 packages 但页面没更新

使用 `pnpm dev:admin-with-shared`，或再跑一次 `pnpm build:packages`。

### 类型检查失败

```bash
pnpm build:packages
pnpm type-check
```

### 清理后重建

```bash
pnpm install
pnpm build:packages
pnpm dev:admin
```

## 目录

```
ingot-admin/
├── apps/admin|admin-platform|dev-portal
├── plugins/platform|security|org|member|auth
├── packages/admin-core|admin-common|auth-core|shared|http-client|vite-config
└── examples/admin-plugin|admin-theme
```

## 相关文档

- [开发模式](./development-model.md)
- [网络请求](./network.md)
- [插件开发](./plugin-development.md)
- [App 开发](./app-development.md)
- [主题开发](./theme-development.md)
- [菜单 view_path](./menu-view-path.md)
- [添加新 Package](./add-new-package.md)
- [TypeScript 配置模板](./typescript-config-template.md)
- [Monorepo 构建优化](./monorepo-build-optimization.md)
