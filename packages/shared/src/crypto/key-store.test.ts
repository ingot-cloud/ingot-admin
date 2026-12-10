import { describe, expect, it, vi } from "vitest";
import { KeyStore } from "./key-store";
import { createEnvelopeSession } from "./envelope";
import type { PublicKeyInfo } from "./types";

const info = (publicKey: string): PublicKeyInfo => ({
  kid: "same-version",
  publicKey,
  active: true,
  alg: "RSA-OAEP-256",
});

function fixture(fetcher: () => Promise<PublicKeyInfo[]>) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  return {
    store: () => new KeyStore({ fetcher, storage, storageKey: "public" }),
    cached: () => values.get("public"),
  };
}

vi.mock("./rsa-oaep", () => ({
  importRsaPublicKey: async (key: string) => ({ name: key }),
  wrapCek: async (_bytes: Uint8Array, key: { name: string }) => key.name,
}));

describe("主动登录刷新公钥", () => {
  it("同一版本名换公钥后，每次登录都跳过内存和持久缓存，普通请求复用最新值", async () => {
    const fetcher = vi.fn(async () => [info("old")]);
    const cache = fixture(fetcher);
    const store = cache.store();
    await store.getActiveKey();
    fetcher.mockResolvedValue([info("new")]);
    for (const page of [store, cache.store()]) {
      const result = await createEnvelopeSession(page, undefined, true);
      expect(result.headers["In-Crypto-Sk"]).toBe("new");
    }
    expect((await cache.store().getActiveKey()).publicKey).toMatchObject({ name: "new" });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each(["普通读取", "后台刷新"])(
    "较早的%s晚返回时，不能覆盖主动登录取得的公钥",
    async (source) => {
      let finish!: (keys: PublicKeyInfo[]) => void;
      const old = new Promise<PublicKeyInfo[]>((resolve) => {
        finish = resolve;
      });
      const fetcher = vi.fn(async () => [info("new")]).mockReturnValueOnce(old);
      const cache = fixture(fetcher);
      const store = cache.store();
      const reading = source === "普通读取" ? store.getActiveKey() : store.refresh();
      await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
      const refreshing = store.refresh();
      await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
      await refreshing;
      finish([info("old")]);
      await reading;
      for (const page of [store, cache.store()]) {
        expect((await page.getActiveKey()).publicKey).toMatchObject({ name: "new" });
      }
    },
  );

  it("浏览器禁用持久存储时仍可获取新公钥", async () => {
    const denied = () => {
      throw new Error("storage disabled");
    };
    const store = new KeyStore({
      fetcher: async () => [info("new")],
      storageKey: "public",
      storage: { getItem: denied, setItem: denied, removeItem: denied },
    });
    expect((await store.refresh()).publicKey).toMatchObject({ name: "new" });
  });

  it("刷新失败时不回退到旧公钥或历史版本，下次主动提交重新拉取", async () => {
    const fetcher = vi.fn(async () => [info("old")]);
    const cache = fixture(fetcher);
    const store = cache.store();
    await store.getActiveKey();
    fetcher.mockRejectedValueOnce(new Error("offline"));
    await expect(store.refresh()).rejects.toThrow("offline");
    expect(cache.cached()).toBeUndefined();
    expect(store.getActiveKid()).toBeUndefined();
    fetcher.mockResolvedValueOnce([{ ...info("historical"), active: false }]);
    await expect(store.refresh()).rejects.toThrow();
    fetcher.mockResolvedValueOnce([info("new")]);
    expect((await store.refresh()).publicKey).toMatchObject({ name: "new" });
  });
});
