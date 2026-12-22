import type { AliasOptions, PluginOption, ProxyOptions, UserConfig } from "vite";
import type { ImportsMap } from "unplugin-auto-import/types";
import type { InOfficialPluginOption } from "./official-plugins.js";
import type { InIconifyOfflineOptions } from "./iconify-offline.js";

export interface InViteBaseOptions {
  rootDir: string;
  aliases?: AliasOptions;
  componentDirs?: string[];
  hookDirs?: string[];
  /**
   * 管理台约定目录守卫。为 true 时扫描组件 In*、El* 前缀与 hook/store 保留导出名。
   * 两个管理宿主与脚手架生成的后台开启。
   */
  enforceAppConventions?: boolean;
  iconDir?: string;
  enableDevTools?: boolean;
  extraPlugins?: PluginOption[];
  autoImports?: ImportsMap;
  /**
   * Iconify：开发可在线预览；生产扫描 + extra + collections + used.json 打进本地。
   * 后端菜单等动态图标请开发时打开一次以写入 used.json，或列入 extra / collections。
   */
  iconifyOffline?: InIconifyOfflineOptions;
  /**
   * 组件库 production build 不打包 `virtual:iconify-offline`，留给 App 注入完整集合。
   * 仅 `defineInLibraryConfig` 开启。
   */
  externalizeIconifyOffline?: boolean;
  /**
   * 官方源码插件包名或配置。省略时根据当前 package.json 的 name / dependencies
   * 自动识别已知官方插件（platform / security / org / member / auth）。
   */
  officialPlugins?: Array<string | InOfficialPluginOption>;
  extend?: UserConfig;
}

export interface InAppViteOptions extends InViteBaseOptions {
  /** 仅供本机开发服务器加载的公开清单验证根。 */
  devTrust?: string;
  port: number;
  host?: string;
  /**
   * Vite `server.allowedHosts` / `preview.allowedHosts`。
   * 本机 DEV 默认放行平台与租户两个 `*.localhost` 入口；不要用 `true`（Vite 8 下经常仍拦截）。
   */
  allowedHosts?: string[];
  /** Vite `base`，同时作为资源 publicPath，默认 `/` */
  base?: string;
  /** 构建输出目录，默认 `dist` */
  outDir?: string;
  proxy?: Record<string, string | ProxyOptions>;
}

export interface InLibraryViteOptions extends InViteBaseOptions {
  entry: string;
  name: string;
  fileName?: string;
  external?: Array<string | RegExp>;
}
