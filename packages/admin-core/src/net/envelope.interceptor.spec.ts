import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpClient, type PostFilter, type PreFilter } from "@ingot/http-client";
import { CryptoErrorCode, RESULT_UNKNOWN_CODE } from "@ingot/shared/crypto";
import { RESULT_UNKNOWN_MESSAGE } from "./crypto-feedback";

const createEnvelope = vi.fn();
const openEnvelope = vi.fn();
const refresh = vi.fn();
const identity = vi.hoisted(() => ({ epoch: 0 }));

vi.mock("@/stores/modules/auth", () => ({
  usePermissions: () => ({ contextEpoch: identity.epoch }),
  useAuthStore: () => ({ switchingIdentity: false, loggingOut: false }),
}));

vi.mock("@ingot/shared/crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ingot/shared/crypto")>();
  return {
    ...actual,
    createEnvelope: (...args: unknown[]) => createEnvelope(...args),
    openEnvelope: (...args: unknown[]) => openEnvelope(...args),
  };
});

vi.mock("@/net/crypto", () => ({
  keyStore: {
    refresh: (...args: unknown[]) => refresh(...args),
    getActiveKid: () => "k1",
  },
  cryptoHeaderNames: { md: "In-Crypto-Md", kv: "In-Crypto-Kv", sk: "In-Crypto-Sk", no: "In-Crypto-No", ts: "In-Crypto-Ts", nh: "In-Crypto-Nh" },
  rawInstance: { request: vi.fn() },
}));

const { default: EnvelopeRequestInterceptor } = await import("./interceptor/request/envelope");
const { default: EnvelopeResponseInterceptor } = await import("./interceptor/response/envelope");
const { rawInstance } = await import("./crypto");

const session = () => ({
  context: { kid: "k1" },
  headers: {
    "In-Crypto-Md": "h2",
    "In-Crypto-Kv": "k1",
    "In-Crypto-Sk": "wrapped",
    "In-Crypto-No": "nonce",
    "In-Crypto-Ts": "1700000000000",
    "Content-Type": "application/vnd.ingot.crypto",
  },
  body: new ArrayBuffer(8),
});

const jsonAdapter = (
  handler: (config: InternalAxiosRequestConfig) => { status?: number; data: unknown; headers?: Record<string, string> },
): AxiosAdapter => {
  return async (config) => {
    const result = handler(config as InternalAxiosRequestConfig);
    return {
      data: result.data,
      status: result.status ?? 200,
      statusText: "OK",
      headers: result.headers ?? {},
      config,
      request: {},
    };
  };
};

describe("h2 信封拦截器", () => {
  beforeEach(() => {
    identity.epoch = 0;
    createEnvelope.mockReset();
    openEnvelope.mockReset();
    refresh.mockReset();
    vi.mocked(rawInstance.request).mockReset();
    createEnvelope.mockResolvedValue(session());
    openEnvelope.mockResolvedValue(new TextEncoder().encode(JSON.stringify({
      code: "S0200",
      message: "ok",
      data: { secret: "plain" },
    })));
    refresh.mockResolvedValue({ kid: "k2" });
  });

  const client = (adapter: AxiosAdapter) =>
    createHttpClient({
      adapter,
      interceptors: {
        request: [EnvelopeRequestInterceptor as PreFilter],
        response: [EnvelopeResponseInterceptor as PostFilter],
      },
    });

  it("准备失败时不发送业务正文", async () => {
    const adapter = vi.fn();
    createEnvelope.mockRejectedValueOnce(new Error("secure context"));
    await expect(client(adapter).post("/api/bff/auth/platform/login", { password: "secret" }, {
      crypto: { refreshKeyset: true },
    })).rejects.toMatchObject({
      message: "登录未完成，请重新登录。如果仍然失败，请刷新页面后再试。",
      kind: "business",
    });
    expect(adapter).not.toHaveBeenCalled();
    expect(createEnvelope).toHaveBeenCalledWith(expect.anything(), expect.anything(), true);
  });

  it("登录加密前刷新清单，请求头是 h2 且没有 Al 或 En", async () => {
    let seen: InternalAxiosRequestConfig | undefined;
    const http = client(jsonAdapter((config) => {
      seen = config;
      return {
        data: new ArrayBuffer(8),
        headers: { "In-Crypto-Md": "h2", "In-Crypto-Kv": "k1" },
      };
    }));
    const result = await http.post("/api/bff/auth/platform/login", { password: "secret" }, {
      crypto: { refreshKeyset: true },
    });
    expect(createEnvelope).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      gatewayPath: "/bff/auth/platform/login",
      method: "POST",
    }), true);
    expect(seen?.data).toBeInstanceOf(ArrayBuffer);
    expect(seen?.headers["In-Crypto-Md"]).toBe("h2");
    expect(seen?.headers["In-Crypto-Al"]).toBeUndefined();
    expect(seen?.headers["In-Crypto-En"]).toBeUndefined();
    expect(seen?.headers["Content-Type"]).toBe("application/vnd.ingot.crypto");
    expect(result.data).toEqual({ secret: "plain" });
  });

  it("登录响应提示换钥时返回本次已认证结果，后台刷新且不重复提交", async () => {
    const adapter = vi.fn(jsonAdapter(() => ({
      data: new ArrayBuffer(8),
      headers: { "In-Crypto-Md": "h2", "In-Crypto-Kv": "k1", "In-Crypto-Nh": "k2" },
    })));
    const result = await client(adapter).post("/api/bff/auth/platform/login", {}, {
      crypto: { refreshKeyset: true },
    });
    expect(result.data).toEqual({ secret: "plain" });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(openEnvelope).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      kid: "k1", hint: "k2",
    }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(rawInstance.request).not.toHaveBeenCalled();
  });

  it("GET 把空明文和原始查询串绑进上下文", async () => {
    let binding: { gatewayPath?: string; rawQuery?: string; plaintext?: Uint8Array; method?: string } = {};
    createEnvelope.mockImplementation(async (_store: unknown, value: typeof binding) => {
      binding = value;
      return session();
    });
    await client(jsonAdapter(() => ({
      data: new ArrayBuffer(8),
      headers: { "In-Crypto-Md": "h2", "In-Crypto-Kv": "k1" },
    }))).get("/api/member/v1/app/user", { a: "1", b: "2" }, { crypto: {} });
    expect(binding.method).toBe("GET");
    expect(binding.gatewayPath).toBe("/member/v1/app/user");
    expect(binding.rawQuery).toBe("a=1&b=2");
    expect(binding.plaintext).toEqual(new Uint8Array());
  });

  it("认证前的明文成功码是结果未知，读不到业务数据", async () => {
    await expect(client(jsonAdapter(() => ({
      data: { code: "S0200", message: "已经创建", data: { id: "created" } },
    }))).post("/api/iam/v1/platform/accounts", { name: "app" }, { crypto: {} })).rejects.toMatchObject({
      code: RESULT_UNKNOWN_CODE,
      message: RESULT_UNKNOWN_MESSAGE,
      response: { data: undefined },
    });
    expect(rawInstance.request).not.toHaveBeenCalled();
  });

  it("解密成功后的业务错误仍保留原来的 code", async () => {
    openEnvelope.mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify({
      code: "invalid_credentials",
      message: "账号或密码错误",
      data: {},
    })));
    await expect(client(jsonAdapter(() => ({
      data: new ArrayBuffer(8),
      headers: { "In-Crypto-Md": "h2", "In-Crypto-Kv": "k1" },
    }))).post("/api/bff/auth/platform/login", {}, { crypto: { refreshKeyset: true } })).rejects.toMatchObject({
      code: "invalid_credentials",
      message: "账号或密码错误",
    });
  });

  it("GET 在 kid 不被接受时刷新清单并重发一次", async () => {
    vi.mocked(rawInstance.request).mockImplementation(async (config) => ({
      data: new ArrayBuffer(8),
      status: 200,
      statusText: "OK",
      headers: { "In-Crypto-Md": "h2", "In-Crypto-Kv": "k1" },
      config,
    }));
    const renewed = session();
    createEnvelope.mockResolvedValueOnce({
      ...renewed, body: undefined, headers: { ...renewed.headers, "In-Crypto-Tag": "first" },
    }).mockResolvedValueOnce({
      ...renewed, body: undefined, headers: { ...renewed.headers, "In-Crypto-Tag": "second" },
    });
    const http = client(jsonAdapter(() => ({
      data: { code: CryptoErrorCode.KidUnknown, message: "kid", data: { id: "hidden" } },
    })));
    const result = await http.get("/api/member/v1/app/user", { a: "1" }, { crypto: {} });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(rawInstance.request).toHaveBeenCalledTimes(1);
    const retried = vi.mocked(rawInstance.request).mock.calls[0][0];
    expect(retried.data).toBeUndefined();
    expect(retried.headers?.["In-Crypto-Tag"]).toBe("second");
    expect(createEnvelope).toHaveBeenCalledTimes(2);
    expect(result.data).toEqual({ secret: "plain" });
  });

  it("POST 不因 kid 不被接受或解密失败而重发", async () => {
    await expect(client(jsonAdapter(() => ({
      data: { code: CryptoErrorCode.KidUnknown, message: "kid", data: { id: "hidden" } },
    }))).post("/api/iam/v1/platform/accounts", { name: "app" }, { crypto: {} })).rejects.toMatchObject({
      code: RESULT_UNKNOWN_CODE,
      response: { data: undefined },
    });
    openEnvelope.mockRejectedValueOnce(new Error("tag"));
    await expect(client(jsonAdapter(() => ({
      data: new ArrayBuffer(8),
      headers: { "In-Crypto-Md": "h2", "In-Crypto-Kv": "k1" },
    }))).put("/api/iam/v1/me/password", { password: "secret" }, { crypto: {} })).rejects.toMatchObject({
      code: RESULT_UNKNOWN_CODE,
    });
    expect(rawInstance.request).not.toHaveBeenCalled();
  });

  it("刷新清单期间身份变化后不重发 GET", async () => {
    refresh.mockImplementation(async () => {
      identity.epoch += 1;
    });
    await expect(client(jsonAdapter(() => ({
      data: { code: CryptoErrorCode.KidUnknown },
    }))).get("/api/member/v1/app/user", undefined, {
      __ingotIdentityEpoch: 0,
      crypto: {},
    })).rejects.toMatchObject({ cancelled: true });
    expect(rawInstance.request).not.toHaveBeenCalled();
  });
});
