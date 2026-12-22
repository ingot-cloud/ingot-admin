import { afterEach, describe, expect, it, vi } from "vitest";
import { defineInAppConfig } from "./app";
import { devFileProxy, devFileServer, devFileTrust } from "./dev-file";

// 隔离宿主才有的自动导入依赖，保留真实 Vite 配置合并和清单插件。
vi.mock("./shared.js", () => ({
  createSharedViteConfig: () => ({ config: {}, plugins: [] }),
}));

describe("本机文件入口", () => {
  it("同源数据面和控制面保留 Host，普通业务路径仍走 Gateway", () => {
    const routes = Object.entries(devFileProxy());
    const resolve = (path: string) => routes.find(([rule]) => new RegExp(rule).test(path))?.[1];
    for (const path of ["/api/file/v1/uploads", "/files/v1/uploads/id", "/api/file", "/files?x"]) {
      expect(resolve(path)).toEqual({
        target: process.env.INGOT_FILE_EDGE || "http://127.0.0.1:5590",
        changeOrigin: false,
      });
    }
    for (const path of ["/api/files", "/api/filed", "/files2", "/api/iam", "/inner/file"]) {
      expect(resolve(path)).toBeUndefined();
    }
  });

  it("构建、单测和预览不读取本机证书或清单根", () => {
    for (const env of [
      { command: "build", mode: "production" },
      { command: "serve", mode: "test" },
      { command: "serve", isPreview: true, mode: "production" },
    ] as const) {
      expect(devFileServer(env)).toEqual({});
      expect(devFileTrust(env)).toBeUndefined();
    }
  });
});

describe("独立站点清单根", () => {
  const dev = "ingot-h2-v1:dev:1:" + "a".repeat(122);
  const prod = dev.replace(":dev:", ":prod:");
  const serve = { command: "serve", mode: "development" } as const;
  const build = { command: "build", mode: "production" } as const;
  const config = (devTrust: string) =>
    defineInAppConfig({ rootDir: process.cwd(), port: 5100, devTrust });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("开发站只接受 DEV 标记，预览和单测不加载开发站配置", () => {
    vi.stubEnv("INGOT_WEB_H2", prod);
    expect(config(dev)(serve).plugins?.[0]).toMatchObject({ name: "ingot-release-trust" });
    expect(() => config(prod)(serve)).toThrow("前端信任输入无效");
    expect(() => config(prod)({ ...serve, isPreview: true })).not.toThrow();
    expect(() => config(prod)({ ...serve, mode: "test" })).not.toThrow();
    expect(() => config(dev.replace(":1:", ":9007199254740992:"))(serve)).toThrow("前端信任输入无效");
  });

  it("构建只使用发布标记，拒绝注入 DEV 公钥", () => {
    vi.stubEnv("INGOT_WEB_H2", prod);
    expect(config("invalid")(build).plugins?.[0]).toMatchObject({ name: "ingot-release-trust" });
    vi.stubEnv("INGOT_WEB_H2", dev);
    expect(() => config(dev)(build)).toThrow("前端信任输入无效");
  });
});
