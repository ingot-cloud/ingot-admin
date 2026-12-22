import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ConfigEnv, ProxyOptions } from "vite";

/** 保留浏览器 Host。文件路径优先于通用 /api，入口不可用时禁止转发到 Gateway。 */
export function devFileProxy(): Record<string, ProxyOptions> {
  const target = process.env.INGOT_FILE_EDGE || "http://127.0.0.1:5590";
  return {
    "^/api/file(?:/|$|[?])": { target, changeOrigin: false },
    "^/files(?:/|$|[?])": { target, changeOrigin: false },
  };
}

/** 只在本机开发服务器读取站点证书，构建和预览不依赖开发机私钥。 */
export function devFileServer(env: ConfigEnv) {
  if (env.command !== "serve" || env.isPreview || env.mode === "test") return {};
  const root = join(homedir(), ".ingot", "file-dev", "web");
  return {
    host: "127.0.0.1",
    strictPort: true,
    https: {
      cert: readFileSync(join(root, "web.crt")),
      key: readFileSync(join(root, "web.key")),
    },
  };
}

/** 独立 Setup 实例使用自己的 h2 验签根，开发服务器不读取服务端密钥。 */
export function devFileTrust(env: ConfigEnv): string | undefined {
  if (env.command !== "serve" || env.isPreview || env.mode === "test") return;
  const path = join(homedir(), ".ingot", "file-dev", "web", "h2-public.txt");
  const marker = existsSync(path) && readFileSync(path, "utf8").trim();
  if (!marker) throw new Error("请先在后端执行 services-env/dev_file.py trust");
  return marker;
}
