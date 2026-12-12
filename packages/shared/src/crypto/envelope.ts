import { sealContent } from "./aead";
import { openResponseWire } from "./aead";
import { base64UrlEncode } from "./base64";
import { buildRequestContext } from "./context";
import { TransportCryptoError } from "./errors";
import { deriveContentKey } from "./hkdf";
import type { KeyStore } from "./key-store";
import { randomBytes, requireSubtle } from "./provider";
import { wrapRsaCek } from "./rsa-oaep";
import { wrapSm2Cek } from "./sm";
import {
  CRYPTO_CONTENT_TYPE,
  CRYPTO_MD,
  DEFAULT_HEADER_NAMES,
  contentKeyLength,
  type CryptoHeaderNames,
  type EnvelopeContext,
  type TransportBinding,
} from "./types";

const MAX_PLAINTEXT_BYTES = 1024 * 1024;

export interface EnvelopeSession {
  headers: Record<string, string>;
  body: ArrayBuffer | undefined;
  context: EnvelopeContext;
}

export interface ResponseCipher {
  status: number;
  kid: string;
  hint: string;
  wire: Uint8Array;
}

function unixMillis(now: number): string {
  if (!Number.isSafeInteger(now) || now < 0) throw new TransportCryptoError("时间戳无效");
  const text = String(now);
  if (!/^(0|[1-9]\d*)$/u.test(text)) throw new TransportCryptoError("时间戳无效");
  return text;
}

function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  const body = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(body).set(bytes);
  return body;
}

/**
 * 生成一次请求的 h2 信封。GET 的空明文信封只放入 In-Crypto-Tag。
 * refreshKeyset 为真时必须先刷新清单，缓存不能顶上。
 */
export async function createEnvelope(
  keyStore: KeyStore,
  binding: TransportBinding,
  refreshKeyset = false,
): Promise<EnvelopeSession> {
  requireSubtle();
  const isGet = binding.method.toUpperCase() === "GET";
  if (isGet && binding.plaintext.length !== 0) {
    throw new TransportCryptoError("加密 GET 不接受业务正文");
  }
  if (binding.plaintext.length > MAX_PLAINTEXT_BYTES) {
    throw new TransportCryptoError("明文超过 1 MiB");
  }
  const active = await (refreshKeyset ? keyStore.refresh() : keyStore.getActiveKey());
  const cek = randomBytes(contentKeyLength(active.suite));
  const nonce = randomBytes(16);
  const timestamp = unixMillis(Date.now());
  const wrapped =
    active.suite === "RSA_AES256GCM"
      ? await wrapRsaCek(cek, active.publicKey)
      : await wrapSm2Cek(active.publicKey, cek);
  const requestContext = buildRequestContext({
    suite: active.suite,
    kid: active.kid,
    wrappedKey: wrapped,
    nonce,
    timestamp,
    method: binding.method,
    gatewayPath: binding.gatewayPath,
    rawQuery: binding.rawQuery,
    bffContextVersion: binding.bffContextVersion,
  });
  const key = await deriveContentKey(active.suite, cek, active.kid, nonce, "req");
  const iv = randomBytes(12);
  const wire = await sealContent(active.suite, key, iv, requestContext, binding.plaintext);
  const names = DEFAULT_HEADER_NAMES;
  const headers = headerRecord(names, { kid: active.kid, wrapped, nonce, timestamp });
  if (isGet) headers[names.tag] = base64UrlEncode(wire);
  return {
    headers,
    body: isGet ? undefined : copyBuffer(wire),
    context: {
      suite: active.suite,
      cek,
      kid: active.kid,
      nonce,
      timestamp,
      requestContext,
    },
  };
}

function headerRecord(
  names: CryptoHeaderNames,
  value: { kid: string; wrapped: Uint8Array; nonce: Uint8Array; timestamp: string },
): Record<string, string> {
  return {
    [names.md]: CRYPTO_MD,
    [names.kv]: value.kid,
    [names.sk]: base64UrlEncode(value.wrapped),
    [names.no]: base64UrlEncode(value.nonce),
    [names.ts]: value.timestamp,
    "Content-Type": CRYPTO_CONTENT_TYPE,
  };
}

/** 用响应里看到的状态码、kid 和轮换提示重算 AAD。这些值被改过，解密就会失败。 */
export async function openEnvelope(
  context: EnvelopeContext,
  response: ResponseCipher,
): Promise<Uint8Array> {
  return openResponseWire(
    context.suite,
    context.cek,
    context.kid,
    context.nonce,
    context.requestContext,
    response.status,
    response.kid,
    response.hint,
    response.wire,
  );
}

export interface ObservedHeaders {
  kind: "h2" | "plain" | "rejected";
  kid: string;
  hint: string;
}

/** Md 不是 h2，或出现 Al / En，都拒绝。没有 Md 则是认证前的明文。 */
export function observeCryptoHeaders(
  read: (name: string) => string | undefined,
): ObservedHeaders {
  const present = (name: string): boolean => read(name) !== undefined;
  if (present("In-Crypto-Al") || present("In-Crypto-En")) {
    return { kind: "rejected", kid: "", hint: "" };
  }
  const md = read("In-Crypto-Md");
  if (md === undefined) return { kind: "plain", kid: "", hint: "" };
  if (md !== CRYPTO_MD) return { kind: "rejected", kid: "", hint: "" };
  const kid = read("In-Crypto-Kv");
  if (!kid) return { kind: "rejected", kid: "", hint: "" };
  return { kind: "h2", kid, hint: read("In-Crypto-Nh") ?? "" };
}
