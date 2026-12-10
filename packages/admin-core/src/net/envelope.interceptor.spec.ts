import { AxiosError } from "axios";
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpClient, type PostFilter, type PreFilter, type R } from "@ingot/http-client";
import { CryptoErrorCode } from "@ingot/shared/crypto";

const createEnvelopeSession = vi.fn();
const applyEncryptedRequest = vi.fn();
const decryptResponseBody = vi.fn();
const refresh = vi.fn();
const maybeRefreshKeyOnKidMismatch = vi.fn();
const isEnvelopeResponse = vi.fn();
const identity = vi.hoisted(() => ({ epoch: 0 }));
vi.mock("@/stores/modules/auth", () => ({
  usePermissions: () => ({ contextEpoch: identity.epoch }),
  useAuthStore: () => ({ switchingIdentity: false, loggingOut: false }),
}));

vi.mock("@ingot/shared/crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ingot/shared/crypto")>();
  return {
    ...actual,
    createEnvelopeSession: (...args: unknown[]) => createEnvelopeSession(...args),
    applyEncryptedRequest: (...args: unknown[]) => applyEncryptedRequest(...args),
    decryptResponseBody: (...args: unknown[]) => decryptResponseBody(...args),
  };
});

vi.mock("@/net/crypto", () => ({
  keyStore: { refresh: (...args: unknown[]) => refresh(...args) },
  cryptoHeaderNames: { md: "Md", kv: "Kv", sk: "Sk", no: "No", ts: "Ts" },
  rawInstance: {
    request: vi.fn(),
  },
  maybeRefreshKeyOnKidMismatch: (...args: unknown[]) => maybeRefreshKeyOnKidMismatch(...args),
  isEnvelopeResponse: (...args: unknown[]) => isEnvelopeResponse(...args),
}));

const { default: EnvelopeRequestInterceptor } = await import("./interceptor/request/envelope");
const { default: EnvelopeResponseInterceptor } = await import("./interceptor/response/envelope");
const { rawInstance } = await import("./crypto");

const jsonAdapter = (
  handler: (config: InternalAxiosRequestConfig) => { status?: number; data: unknown },
): AxiosAdapter => {
  return async (config) => {
    const result = handler(config as InternalAxiosRequestConfig);
    return {
      data: result.data,
      status: result.status ?? 200,
      statusText: "OK",
      headers: {},
      config,
      request: {},
    };
  };
};

describe("信封拦截器", () => {
  beforeEach(() => {
    identity.epoch = 0;
    createEnvelopeSession.mockReset();
    applyEncryptedRequest.mockReset();
    decryptResponseBody.mockReset();
    refresh.mockReset();
    maybeRefreshKeyOnKidMismatch.mockReset();
    isEnvelopeResponse.mockReset();
    vi.mocked(rawInstance.request).mockReset();
    createEnvelopeSession.mockResolvedValue({
      context: { kid: "k1" },
      headers: { Md: "h1", Kv: "k1" },
    });
    applyEncryptedRequest.mockImplementation(
      async (source: { data?: unknown; params?: unknown }) => ({
        data: { data: "cipher" },
        params: source.params,
        plainData: source.data,
        plainParams: source.params,
      }),
    );
    decryptResponseBody.mockImplementation(async (body: unknown) => body);
    isEnvelopeResponse.mockReturnValue(true);
    refresh.mockResolvedValue(undefined);
  });

  const login = {
    feedback: "silent" as const,
    crypto: { refreshPublicKey: true, request: { mode: "whole" as const } },
  };
  const friendly = "登录未完成，请重新登录。如果仍然失败，请刷新页面后再试。";
  const client = (adapter: AxiosAdapter) =>
    createHttpClient({
      adapter,
      interceptors: {
        request: [EnvelopeRequestInterceptor],
        response: [EnvelopeResponseInterceptor],
      },
    });

  it("准备失败时只返回友好提示，不发送登录请求", async () => {
    const adapter = vi.fn();
    createEnvelopeSession.mockRejectedValueOnce(new Error("importKey failed"));
    await expect(client(adapter).post("/login", {}, login)).rejects.toMatchObject({
      message: friendly,
      kind: "business",
    });
    expect(adapter).not.toHaveBeenCalled();
  });

  it.each([200, 400])("解包失败 HTTP %i 保留业务码且隐藏技术文案，不新增重发", async (status) => {
    const data = { code: CryptoErrorCode.KeyUnwrapError, message: "内容密钥解包失败", data: {} };
    const adapter: AxiosAdapter = async (config) => {
      const response = { status, statusText: "", headers: {}, data, config };
      if (status >= 400)
        throw new AxiosError("Bad request", undefined, config, undefined, response);
      return response;
    };
    await expect(client(adapter).post("/login", {}, login)).rejects.toMatchObject({
      code: data.code,
      status,
      message: friendly,
    });
    expect(createEnvelopeSession).toHaveBeenCalledWith(expect.anything(), expect.anything(), true);
    expect(rawInstance.request).not.toHaveBeenCalled();
  });

  it("普通加密操作也隐藏解密细节，保留业务码，不显示登录提示", async () => {
    const data = { code: CryptoErrorCode.DecryptError, message: "解密异常", data: {} };
    await expect(
      client(jsonAdapter(() => ({ data }))).post(
        "/example",
        {},
        {
          crypto: { request: { mode: "whole" } },
        },
      ),
    ).rejects.toMatchObject({
      code: data.code,
      message: "暂时无法完成操作，请重试。如果仍然失败，请刷新页面后再试。",
    });
  });

  it("正常业务提示不被替换", async () => {
    const data = { code: "invalid_credentials", message: "账号或密码错误", data: {} };
    await expect(
      client(jsonAdapter(() => ({ data }))).post("/login", {}, login),
    ).rejects.toMatchObject({ code: data.code, message: data.message });
  });

  it("等待新公钥期间身份变化时取消发送", async () => {
    const adapter = vi.fn();
    createEnvelopeSession.mockImplementationOnce(async () => {
      identity.epoch += 1;
      return { context: { kid: "k1" }, headers: {} };
    });
    await expect(
      client(adapter).post("/login", {}, { ...login, __ingotIdentityEpoch: 0 }),
    ).rejects.toMatchObject({ cancelled: true });
    expect(adapter).not.toHaveBeenCalled();
  });

  it("whole 模式加密请求体并解密响应", async () => {
    const http = createHttpClient({
      adapter: jsonAdapter(() => ({
        data: { code: "S0200", message: "ok", data: { secret: "cipher" } },
      })),
      interceptors: {
        request: [EnvelopeRequestInterceptor as PreFilter],
        response: [EnvelopeResponseInterceptor as PostFilter],
      },
    });

    decryptResponseBody.mockResolvedValue({
      code: "S0200",
      message: "ok",
      data: { secret: "plain" },
    });

    const result = await http.post(
      "/api/secure",
      { name: "app" },
      { crypto: { request: { mode: "whole" }, response: { mode: "full" } } },
    );

    expect(createEnvelopeSession).toHaveBeenCalled();
    expect(applyEncryptedRequest).toHaveBeenCalled();
    expect(decryptResponseBody).toHaveBeenCalled();
    expect(result.data).toEqual({ secret: "plain" });
  });

  it("query 模式加密 params", async () => {
    let seenParams: unknown;
    const http = createHttpClient({
      adapter: jsonAdapter((config) => {
        seenParams = config.params;
        return { data: { code: "S0200", message: "ok", data: {} } };
      }),
      interceptors: {
        request: [EnvelopeRequestInterceptor as PreFilter],
        response: [EnvelopeResponseInterceptor as PostFilter],
      },
    });
    applyEncryptedRequest.mockResolvedValue({
      params: { data: "cipher-query" },
      plainParams: { q: "1" },
    });
    await http.get("/api/secure", { q: "1" }, { crypto: { request: { mode: "query" } } });
    expect(seenParams).toEqual({ data: "cipher-query" });
  });

  it("field 模式加密请求字段", async () => {
    let seenData: unknown;
    const http = createHttpClient({
      adapter: jsonAdapter((config) => {
        seenData = config.data;
        return { data: { code: "S0200", message: "ok", data: {} } };
      }),
      interceptors: {
        request: [EnvelopeRequestInterceptor as PreFilter],
        response: [EnvelopeResponseInterceptor as PostFilter],
      },
    });
    applyEncryptedRequest.mockResolvedValue({
      data: { name: "cipher-field", age: 1 },
      plainData: { name: "alice", age: 1 },
    });
    await http.post(
      "/api/secure",
      { name: "alice", age: 1 },
      { crypto: { request: { mode: "field", fields: ["name"] } } },
    );
    expect(JSON.parse(String(seenData))).toEqual({ name: "cipher-field", age: 1 });
  });

  it("kid 失效时刷新公钥并重试一次", async () => {
    vi.mocked(rawInstance.request).mockResolvedValue({
      data: { code: "S0200", message: "ok", data: { ok: true } },
      status: 200,
      statusText: "OK",
      headers: {},
      config: {},
    } as AxiosResponse<R>);
    decryptResponseBody.mockResolvedValue({ code: "S0200", message: "ok", data: { ok: true } });

    const http = createHttpClient({
      adapter: jsonAdapter(() => ({
        data: { code: CryptoErrorCode.KidUnknown, message: "kid unknown", data: {} },
      })),
      interceptors: {
        request: [EnvelopeRequestInterceptor as PreFilter],
        response: [EnvelopeResponseInterceptor as PostFilter],
      },
    });

    const result = await http.post(
      "/api/secure",
      { name: "app" },
      { crypto: { request: { mode: "whole" }, response: { mode: "full" } } },
    );
    expect(refresh).toHaveBeenCalled();
    expect(rawInstance.request).toHaveBeenCalledTimes(1);
    expect(result.data).toEqual({ ok: true });
  });

  it("刷新加密公钥期间身份变化后不重放旧请求", async () => {
    refresh.mockImplementation(async () => {
      identity.epoch += 1;
    });
    const http = createHttpClient({
      adapter: jsonAdapter(() => ({ data: { code: CryptoErrorCode.KidUnknown } })),
      interceptors: {
        request: [EnvelopeRequestInterceptor],
        response: [EnvelopeResponseInterceptor],
      },
    });
    await expect(
      http.post(
        "/api/secure",
        { password: "memory-only" },
        { __ingotIdentityEpoch: 0, crypto: { request: { mode: "whole" } } },
      ),
    ).rejects.toMatchObject({ cancelled: true });
    expect(rawInstance.request).not.toHaveBeenCalled();
  });
});
