import { fileURLToPath } from "node:url";
import {
  defineInAppConfig,
  DEV_BFF_ALLOWED_HOSTS,
  devFileProxy,
  devFileTrust,
  devFileServer,
} from "@ingot/vite-config";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

export default defineInAppConfig((env) => ({
  rootDir,
  devTrust: devFileTrust(env),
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
    ...devFileProxy(),
    "/api": {
      target: "http://localhost:7980",
      changeOrigin: false,
      rewrite: (path) => path.replace(/^\/api(?=\/|$)/, "") || "/",
    },
  },
  extend: {
    server: { ...devFileServer(env), allowedHosts: [...DEV_BFF_ALLOWED_HOSTS] },
    preview: { allowedHosts: [...DEV_BFF_ALLOWED_HOSTS] },
  },
}));
