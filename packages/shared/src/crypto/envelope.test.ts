import { afterEach, expect, it, vi } from "vitest";
import { createEnvelope } from "./envelope";
import type { KeyStore } from "./key-store";
import { randomBytes } from "./provider";

afterEach(() => vi.unstubAllGlobals());

it("安全上下文不可用时直接失败，不读取清单也不使用 Math.random", async () => {
  const random = vi.spyOn(Math, "random");
  vi.stubGlobal("isSecureContext", false);
  const store = {
    refresh: vi.fn(),
    getActiveKey: vi.fn(),
  } as unknown as KeyStore;
  await expect(createEnvelope(store, {
    method: "POST",
    gatewayPath: "/iam/v1/me/password",
    rawQuery: "",
    bffContextVersion: "",
    plaintext: new TextEncoder().encode('{"password":"secret"}'),
  })).rejects.toThrow(/安全上下文/);
  expect(store.getActiveKey).not.toHaveBeenCalled();
  expect(store.refresh).not.toHaveBeenCalled();
  expect(random).not.toHaveBeenCalled();
  random.mockRestore();
});

it("随机数只来自 crypto.getRandomValues", () => {
  const random = vi.spyOn(Math, "random");
  const bytes = randomBytes(16);
  expect(bytes).toHaveLength(16);
  expect(random).not.toHaveBeenCalled();
  random.mockRestore();
});
