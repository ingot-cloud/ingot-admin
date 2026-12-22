import { basename, join } from "node:path";
import { loadEnv, mergeConfig } from "vite";
import type { ConfigEnv, UserConfig } from "vite";
import { createSharedViteConfig } from "./shared.js";
import type { InAppViteOptions } from "./types.js";

export type InViteConfigFactory = (env: ConfigEnv) => UserConfig;

export type InAppViteOptionsFactory = (env: ConfigEnv) => InAppViteOptions;

/** 本机 DEV 平台、租户两个同源宿主；Vite DNS rebinding 默认只放行 localhost / *.localhost。 */
export const DEV_BFF_ALLOWED_HOSTS = ["tenant.localhost", "platform.localhost"];

export const defineInAppConfig = (
  options: InAppViteOptions | InAppViteOptionsFactory,
): InViteConfigFactory => {
  return (configEnv) => {
    const resolved = typeof options === "function" ? options(configEnv) : options;
    const env = loadEnv(configEnv.mode, resolved.rootDir);
    const symbol = env.VITE_APP_SYMBOL || "ingot";
    const shared = createSharedViteConfig(resolved, symbol);
    // 在 Vite 读取共享包时替换公开信任材料，避免改写源码或在并行构建之间共享站点配置。
    const marker = process.env.INGOT_WEB_H2;
    const building = configEnv.command === "build";
    const devServer = !configEnv.isPreview && configEnv.mode !== "test";
    const trust = building ? marker : devServer ? resolved.devTrust : undefined;
    if (trust) {
      const valid = building
        ? /^ingot-h2-v1:(?:test|prod):[1-9]\d*(?::[A-Za-z0-9_-]{122}){1,2}$/
        : /^ingot-h2-v1:dev:[1-9]\d*(?::[A-Za-z0-9_-]{122}){1,2}$/;
      if (!valid.test(trust) || !Number.isSafeInteger(Number(trust.split(":")[2]))) {
        throw new Error("前端信任输入无效");
      }
      shared.plugins.unshift({
        name: "ingot-release-trust",
        enforce: "pre",
        load(id) {
          if (
            !/\/packages\/shared\/(?:src|dist)\/crypto\/trust\.[jt]s$/.test(id.replace(/\\/g, "/"))
          )
            return;
          return [
            "const [, , minimum, ...roots] = " + JSON.stringify(trust) + '.split(":");',
            "export const MIN_GENERATION = Number(minimum);",
            "export const BUILTIN_ROOT_SPKIS = roots;",
          ].join("\n");
        },
      });
    }
    const host = resolved.host ?? "0.0.0.0";
    const allowedHosts = resolved.allowedHosts ?? DEV_BFF_ALLOWED_HOSTS;
    const config = mergeConfig(shared.config, {
      plugins: shared.plugins,
      base: resolved.base ?? "/",
      server: {
        host,
        port: resolved.port,
        proxy: resolved.proxy,
        allowedHosts,
      },
      preview: {
        host,
        port: resolved.port,
        allowedHosts,
      },
      build: {
        outDir:
          marker && process.env.INGOT_WEB_DIST
            ? join(
                process.env.INGOT_WEB_DIST,
                basename(resolved.rootDir) === "admin-platform" ? "platform" : "tenant",
              )
            : (resolved.outDir ?? "dist"),
        rolldownOptions: {
          output: {
            chunkFileNames: "static/js/[name]-[hash].js",
            entryFileNames: "static/js/[name]-[hash].js",
            assetFileNames: "static/[ext]/[name]-[hash].[ext]",
          },
        },
      },
    });

    return mergeConfig(config, resolved.extend ?? {});
  };
};
