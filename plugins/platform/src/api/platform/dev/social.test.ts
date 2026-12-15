import { describe, expect, it, vi } from "vitest";
import { SocialPageAPI, UpdateSocialAPI } from "./social";

const request = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@ingot/admin-core", () => ({
  request,
  filterParams: (data: Record<string, unknown>) => {
    for (const key of Object.keys(data)) if (!data[key]) data[key] = null;
  },
}));

describe("社交配置密钥", () => {
  it("仅提交主动填写的新密钥，空白不发送 null", async () => {
    for (const appSecret of [undefined, "", "   "]) {
      await UpdateSocialAPI({ id: "7", name: "新名称", appSecret });
      expect(request.put.mock.lastCall?.[1]).toEqual({ id: "7", name: "新名称" });
    }
    await UpdateSocialAPI({ id: "7", appSecret: "replacement" });
    expect(request.put.mock.lastCall?.[1]).toEqual({ id: "7", appSecret: "replacement" });
  });

  it("列表仅发送名称筛选条件", async () => {
    const old = { name: "登录", appSecret: "old" };
    await SocialPageAPI({ current: 1, size: 20 }, old);
    expect(request.get.mock.lastCall?.[1]).toEqual({ current: 1, size: 20, name: "登录" });
  });
});
