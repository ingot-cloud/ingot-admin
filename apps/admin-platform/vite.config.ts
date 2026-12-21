import { fileURLToPath } from "node:url";
import { defineInAppConfig, DEV_BFF_ALLOWED_HOSTS } from "@ingot/vite-config";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

export default defineInAppConfig({
  rootDir,
  port: 5799,
  allowedHosts: [...DEV_BFF_ALLOWED_HOSTS],
  iconDir: fileURLToPath(new URL("../../packages/admin-core/src/assets/icons", import.meta.url)),
  aliases: {
    "@": fileURLToPath(new URL("./src", import.meta.url)),
  },
  enforceAppConventions: true,
  officialPlugins: [
    "@ingot/auth-plugin",
    "@ingot/platform-plugin",
    "@ingot/security-plugin",
    "@ingot/member-plugin",
    "@ingot/help-plugin",
  ],
  iconifyOffline: {
    collections: ["ep"],
  },
  proxy: {
    // 隔离联调可显式指向受保护入口，禁止将文件字节直送 Gateway。
    ...(process.env.INGOT_FILE_EDGE
      ? {
          "/api/file/": { target: process.env.INGOT_FILE_EDGE, changeOrigin: false },
          "/files/": { target: process.env.INGOT_FILE_EDGE, changeOrigin: false },
        }
      : {
          "/api/file/": { target: "http://127.0.0.1:1", bypass: () => false },
          "/files/": { target: "http://127.0.0.1:1", bypass: () => false },
        }),
    "/api": {
      target: "http://localhost:7980",
      changeOrigin: false,
      rewrite: (path) => path.replace(/^\/api(?=\/|$)/, "") || "/",
    },
  },
  extend: {
    server: { allowedHosts: [...DEV_BFF_ALLOWED_HOSTS] },
    preview: { allowedHosts: [...DEV_BFF_ALLOWED_HOSTS] },
  },
});
