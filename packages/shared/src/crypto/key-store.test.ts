import { beforeAll, describe, expect, it, vi } from "vitest";
import { base64UrlEncode } from "./base64";
import { utf8 } from "./bytes";
import { createEnvelope } from "./envelope";
import { JWS_HEADER_JSON } from "./jws";
import { KeyStore, KEYSET_REFRESH_INTERVAL_MS } from "./key-store";
import { smCryptoRequested } from "./sm";

let root!: CryptoKeyPair;
let rootSpki = "";
let rsaSpki = "";

beforeAll(async () => {
  root = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  rootSpki = base64UrlEncode(new Uint8Array(await crypto.subtle.exportKey("spki", root.publicKey)));
  const rsa = await crypto.subtle.generateKey(
    { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["encrypt", "decrypt"],
  );
  rsaSpki = base64UrlEncode(new Uint8Array(await crypto.subtle.exportKey("spki", rsa.publicKey)));
});

const NOW = 1_700_000_000_000;

async function sign(payload: Uint8Array, privateKey: CryptoKey = root.privateKey): Promise<string> {
  const header = base64UrlEncode(utf8(JWS_HEADER_JSON));
  const body = base64UrlEncode(payload);
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, utf8(`${header}.${body}`)),
  );
  return `${header}.${body}.${base64UrlEncode(signature)}`;
}

function payload(generation: number, publicKey = rsaSpki, expiresAt = 2_000_000_000): Uint8Array {
  return utf8(JSON.stringify({
    version: 1,
    purpose: "transport-crypto",
    audience: "shared",
    generation,
    issuedAt: 1_700_000_000,
    notBefore: 1_700_000_000,
    expiresAt,
    activeKid: "k-active",
    keys: [{
      kid: "k-active",
      suite: "RSA_AES256GCM",
      keyFormat: "SPKI_DER",
      publicKey,
      status: "active",
    }],
  }));
}

function memory() {
  const values = new Map<string, string>();
  return {
    storage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
    values,
  };
}

describe("KeyStore", () => {
  it("GET 只发送唯一的空明文标签，重发重新生成，禁止携带业务正文", async () => {
    const store = new KeyStore({
      fetcher: () => sign(payload(1)),
      roots: [rootSpki],
      now: () => NOW,
    });
    const binding = {
      method: "GET",
      gatewayPath: "/member/v1/app/user",
      rawQuery: "x=1&x=2",
      bffContextVersion: "",
      plaintext: new Uint8Array(),
    };
    const first = await createEnvelope(store, binding);
    const next = await createEnvelope(store, binding);
    expect(first.body).toBeUndefined();
    expect(first.headers["In-Crypto-Tag"]).toMatch(/^[\w-]{38}$/u);
    expect(next.headers["In-Crypto-Tag"]).not.toBe(first.headers["In-Crypto-Tag"]);
    await expect(createEnvelope(store, { ...binding, plaintext: utf8("{}") })).rejects.toThrow(/GET/);
  });

  it("登录强制刷新清单，普通调用在 12 小时内复用缓存", async () => {
    let clock = NOW;
    const jose = await sign(payload(1));
    const fetcher = vi.fn(async () => jose);
    const cache = memory();
    const store = new KeyStore({
      fetcher,
      storage: cache.storage,
      storageKey: "keyset",
      roots: [rootSpki],
      now: () => clock,
    });
    await store.getActiveKey();
    await store.getActiveKey();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await createEnvelope(store, {
      method: "POST",
      gatewayPath: "/bff/auth/platform/login",
      rawQuery: "",
      bffContextVersion: "",
      plaintext: utf8('{"password":"secret"}'),
    }, true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(smCryptoRequested()).toBe(false);
    clock += KEYSET_REFRESH_INTERVAL_MS + 1;
    await store.getActiveKey();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("超过 12 小时后刷新失败，未过期缓存仍可用于已登录请求", async () => {
    let clock = NOW;
    const jose = await sign(payload(1));
    const fetcher = vi.fn(async () => jose);
    const store = new KeyStore({ fetcher, roots: [rootSpki], now: () => clock });
    await store.getActiveKey();
    clock += KEYSET_REFRESH_INTERVAL_MS + 1;
    fetcher.mockRejectedValue(new Error("offline"));
    expect((await store.getActiveKey()).kid).toBe("k-active");
    await expect(store.refresh()).rejects.toThrow("offline");
    expect(store.getActiveKid()).toBe("k-active");
  });

  it("更低世代和相同世代的不同 payload 都拒绝，并记住最高世代", async () => {
    const fetcher = vi.fn(async () => sign(payload(2)));
    const store = new KeyStore({ fetcher, roots: [rootSpki], now: () => NOW, minGeneration: 1 });
    expect((await store.refresh()).generation).toBe(2);
    fetcher.mockImplementationOnce(async () => sign(payload(1)));
    await expect(store.refresh()).rejects.toThrow(/最高世代/);
    expect((await store.getActiveKey()).generation).toBe(2);
    const other = await crypto.subtle.generateKey(
      { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["encrypt", "decrypt"],
    );
    const otherSpki = base64UrlEncode(new Uint8Array(await crypto.subtle.exportKey("spki", other.publicKey)));
    fetcher.mockImplementationOnce(async () => sign(payload(2, otherSpki)));
    await expect(store.refresh()).rejects.toThrow(/payload/);
    expect((await store.getActiveKey()).generation).toBe(2);
  });

  it("清空缓存后，低于构建内置最低世代的清单仍然拒绝", async () => {
    const fetcher = vi.fn(async () => sign(payload(1)));
    const store = new KeyStore({ fetcher, roots: [rootSpki], now: () => NOW, minGeneration: 2 });
    await expect(store.refresh()).rejects.toThrow(/最低世代/);
    expect(store.getActiveKid()).toBeUndefined();
  });

  it("过期清单不能加密，较早返回的旧清单不能覆盖登录刷新", async () => {
    let release!: (jose: string) => void;
    const slow = new Promise<string>((resolve) => {
      release = resolve;
    });
    const fetcher = vi.fn(async () => sign(payload(3)));
    fetcher.mockReturnValueOnce(slow);
    const store = new KeyStore({ fetcher, roots: [rootSpki], now: () => NOW });
    const reading = store.getActiveKey();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const refreshed = store.refresh();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await refreshed;
    release(await sign(payload(2)));
    expect((await reading).generation).toBe(3);
    expect((await store.getActiveKey()).generation).toBe(3);

    const expired = new KeyStore({
      fetcher: async () => sign(utf8(JSON.stringify({
        version: 1,
        purpose: "transport-crypto",
        audience: "shared",
        generation: 1,
        issuedAt: 1_699_999_999,
        notBefore: 1_699_999_999,
        expiresAt: 1_700_000_000,
        activeKid: "k-active",
        keys: [{ kid: "k-active", suite: "RSA_AES256GCM", keyFormat: "SPKI_DER", publicKey: rsaSpki, status: "active" }],
      }))),
      roots: [rootSpki],
      now: () => NOW,
    });
    await expect(expired.refresh()).rejects.toThrow(/有效期/);
  });

  it("浏览器禁用持久存储时仍可获取清单", async () => {
    const denied = () => {
      throw new Error("storage disabled");
    };
    const store = new KeyStore({
      fetcher: async () => sign(payload(1)),
      storageKey: "keyset",
      storage: { getItem: denied, setItem: denied, removeItem: denied },
      roots: [rootSpki],
      now: () => NOW,
    });
    expect((await store.refresh()).kid).toBe("k-active");
  });
});
