import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { openContent, openResponseWire, sealContent } from "./aead";
import { base64UrlDecode, base64UrlEncode } from "./base64";
import { buildRequestContext } from "./context";
import { deriveContentKey } from "./hkdf";
import { JWS_HEADER_JSON, verifyKeysetSignatures } from "./jws";
import { verifyKeyset } from "./manifest";
import { smCryptoRequested, wrapSm2Cek } from "./sm";
import { observeCryptoHeaders } from "./envelope";
import { utf8 } from "./bytes";
import type { SuiteName } from "./types";

const vectorPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../../ingot/ingot-framework/ingot-security/ingot-security-crypto/src/test/resources/h2/vectors.json",
);

interface VectorCase {
  suite: SuiteName;
  plaintext: string;
  cek: string;
  wrappedKey: string;
  requestContext: string;
  requestKey: string;
  responseKey: string;
  requestWire: string;
  responseWire: string;
  empty: boolean;
}

const vectors = JSON.parse(readFileSync(vectorPath, "utf8")) as {
  cases: VectorCase[];
  keys: { rsaSpki: string; rsaPkcs8: string; sm2Public: string; sm2Scalar: string };
};

const KID = "k-vector";
const TIMESTAMP = "1700000000000";
const NONCE = Uint8Array.from({ length: 16 }, (_, index) => index + 1);
const IV = Uint8Array.from({ length: 12 }, (_, index) => index + 9);

function contextFor(item: VectorCase, patch?: Partial<Parameters<typeof buildRequestContext>[0]>): Uint8Array {
  return buildRequestContext({
    suite: item.suite,
    kid: KID,
    wrappedKey: base64UrlDecode(item.wrappedKey),
    nonce: NONCE,
    timestamp: TIMESTAMP,
    method: "POST",
    gatewayPath: "/iam/v1/me/password",
    rawQuery: "a=1&b=2",
    bffContextVersion: "1",
    ...patch,
  });
}

async function unwrapRsa(pkcs8: string, wrapped: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    base64UrlDecode(pkcs8),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["decrypt"],
  );
  return new Uint8Array(await crypto.subtle.decrypt({ name: "RSA-OAEP" }, key, base64UrlDecode(wrapped)));
}

describe("后端 h2 向量", () => {
  it("两个套件都有空明文和 JSON 明文", () => {
    for (const suite of ["RSA_AES256GCM", "SM2_SM4GCM"] as const) {
      const rows = vectors.cases.filter((entry) => entry.suite === suite);
      expect(rows.some((entry) => entry.empty)).toBe(true);
      expect(rows.some((entry) => !entry.empty)).toBe(true);
    }
  });

  it("RSA 正例能解包并解开请求和响应，且不加载国密库", async () => {
    const pkcs8 = vectors.keys.rsaPkcs8;
    for (const item of vectors.cases.filter((entry) => entry.suite === "RSA_AES256GCM")) {
      const cek = base64UrlDecode(item.cek);
      expect(await unwrapRsa(pkcs8, item.wrappedKey)).toEqual(cek);
      const context = contextFor(item);
      expect(context).toEqual(base64UrlDecode(item.requestContext));
      const requestKey = await deriveContentKey(item.suite, cek, KID, NONCE, "req");
      const responseKey = await deriveContentKey(item.suite, cek, KID, NONCE, "resp");
      expect(base64UrlEncode(requestKey)).toBe(item.requestKey);
      expect(base64UrlEncode(responseKey)).toBe(item.responseKey);
      expect(bytesEqual(requestKey, responseKey)).toBe(false);
      const plain = base64UrlDecode(item.plaintext);
      expect(await openContent(item.suite, requestKey, context, base64UrlDecode(item.requestWire))).toEqual(plain);
      expect(await sealContent(item.suite, requestKey, IV, context, plain)).toEqual(base64UrlDecode(item.requestWire));
      expect(
        await openResponseWire(item.suite, cek, KID, NONCE, context, 200, KID, "", base64UrlDecode(item.responseWire)),
      ).toEqual(plain);
    }
    expect(smCryptoRequested()).toBe(false);
  });

  it("改路径、查询串、方法、时间戳、nonce、包裹、状态码、kid 或提示的任一字节都会失败", async () => {
    const item = vectors.cases.find((entry) => entry.suite === "RSA_AES256GCM" && !entry.empty);
    if (!item) throw new Error("缺少 RSA 向量");
    const cek = base64UrlDecode(item.cek);
    const context = contextFor(item);
    const wire = base64UrlDecode(item.requestWire);
    const requestKey = await deriveContentKey(item.suite, cek, KID, NONCE, "req");
    const brokenWire = wire.slice();
    brokenWire[brokenWire.length - 1] ^= 1;
    await expect(openContent(item.suite, requestKey, context, brokenWire)).rejects.toThrow();
    const mutations: Array<Partial<Parameters<typeof buildRequestContext>[0]>> = [
      { gatewayPath: "/iam/v1/me/passwordx" },
      { rawQuery: "a=1&b=3" },
      { method: "PUT" },
      { timestamp: "1700000000001" },
      { nonce: Uint8Array.from(NONCE, (byte, index) => (index === 0 ? byte ^ 1 : byte)) },
      { wrappedKey: flip(base64UrlDecode(item.wrappedKey)) },
    ];
    for (const patch of mutations) {
      await expect(openContent(item.suite, requestKey, contextFor(item, patch), wire)).rejects.toThrow();
    }
    await expect(openResponseWire(item.suite, cek, KID, NONCE, context, 201, KID, "", base64UrlDecode(item.responseWire))).rejects.toThrow();
    await expect(openResponseWire(item.suite, cek, KID, NONCE, context, 200, "k-vectorx", "", base64UrlDecode(item.responseWire))).rejects.toThrow();
    await expect(openResponseWire(item.suite, cek, KID, NONCE, context, 200, KID, "k-next", base64UrlDecode(item.responseWire))).rejects.toThrow();
  });

  it("国密向量能解开，112 或 114 字节的包裹被拒绝", async () => {
    const scalar = base64UrlDecode(vectors.keys.sm2Scalar);
    const point = base64UrlDecode(vectors.keys.sm2Public);
    for (const item of vectors.cases.filter((entry) => entry.suite === "SM2_SM4GCM")) {
      const cek = base64UrlDecode(item.cek);
      expect(await unwrapSm2(scalar, base64UrlDecode(item.wrappedKey))).toEqual(cek);
      const context = contextFor(item);
      expect(context).toEqual(base64UrlDecode(item.requestContext));
      const requestKey = await deriveContentKey(item.suite, cek, KID, NONCE, "req");
      const responseKey = await deriveContentKey(item.suite, cek, KID, NONCE, "resp");
      expect(base64UrlEncode(requestKey)).toBe(item.requestKey);
      expect(base64UrlEncode(responseKey)).toBe(item.responseKey);
      const plain = base64UrlDecode(item.plaintext);
      expect(await openContent(item.suite, requestKey, context, base64UrlDecode(item.requestWire))).toEqual(plain);
      expect(await sealContent(item.suite, requestKey, IV, context, plain)).toEqual(base64UrlDecode(item.requestWire));
      expect(
        await openResponseWire(item.suite, cek, KID, NONCE, context, 200, KID, "", base64UrlDecode(item.responseWire)),
      ).toEqual(plain);
      await expect(unwrapSm2(scalar, base64UrlDecode(item.wrappedKey).slice(0, 112))).rejects.toThrow(/113/);
      await expect(unwrapSm2(scalar, concatLength(base64UrlDecode(item.wrappedKey), 114))).rejects.toThrow(/113/);
    }
    const wrapped = await wrapSm2Cek(point, base64UrlDecode(vectors.cases.find((entry) => entry.suite === "SM2_SM4GCM")!.cek));
    expect(wrapped.length).toBe(113);
    expect(wrapped[0]).toBe(0x04);
    expect(await unwrapSm2(scalar, wrapped)).toEqual(base64UrlDecode(vectors.cases.find((entry) => entry.suite === "SM2_SM4GCM")!.cek));
    expect(smCryptoRequested()).toBe(true);
  });

  it("拒绝 h1、Al、En 和错误的 CEK 长度", async () => {
    expect(observeCryptoHeaders(() => undefined).kind).toBe("plain");
    expect(observeCryptoHeaders((name) => (name === "In-Crypto-Md" ? "h1" : undefined)).kind).toBe("rejected");
    expect(observeCryptoHeaders((name) => (name === "In-Crypto-Al" ? "RSA-OAEP" : undefined)).kind).toBe("rejected");
    expect(observeCryptoHeaders((name) => (name === "In-Crypto-En" ? "A256GCM" : undefined)).kind).toBe("rejected");
    await expect(deriveContentKey("RSA_AES256GCM", new Uint8Array(16), KID, NONCE, "req")).rejects.toThrow(/CEK/);
    expect(() => base64UrlDecode("YQ==")).toThrow(/Base64url/);
    expect(() => base64UrlDecode("ab+/")).toThrow(/Base64url/);
  });
});

async function unwrapSm2(scalar: Uint8Array, wrapped: Uint8Array): Promise<Uint8Array> {
  if (wrapped.length !== 113 || wrapped[0] !== 0x04) {
    throw new Error("SM2 包裹不是 113 字节的 C1C3C2");
  }
  const { sm2 } = await import("sm-crypto-v2");
  const hex = bytesToHex(wrapped.subarray(1));
  const opened = sm2.doDecrypt(hex, bytesToHex(scalar), 1, { output: "array" });
  if (!(opened instanceof Uint8Array) || opened.length !== 16) throw new Error("SM2 解包失败");
  return opened;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

function concatLength(bytes: Uint8Array, length: number): Uint8Array {
  const out = new Uint8Array(length);
  out.set(bytes.subarray(0, length));
  return out;
}

function flip(bytes: Uint8Array): Uint8Array {
  const copy = bytes.slice();
  copy[0] ^= 1;
  return copy;
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  return left.every((byte, index) => byte === right[index]);
}

describe("清单验签反例", () => {
  it("拒绝 alg=none、非内置根、双签 payload 不一致、过期和错误世代", async () => {
    const root = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const other = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const rootSpki = new Uint8Array(await crypto.subtle.exportKey("spki", root.publicKey));
    const otherSpki = new Uint8Array(await crypto.subtle.exportKey("spki", other.publicKey));
    const payload = utf8('{"version":1,"purpose":"transport-crypto"}');
    const otherPayload = utf8('{"version":1,"purpose":"other"}');
    const first = await sign(root.privateKey, payload);
    const second = await sign(other.privateKey, payload);
    const mismatched = await sign(root.privateKey, otherPayload);
    expect(await verifyKeysetSignatures(first, [rootSpki])).toEqual(payload);
    expect(await verifyKeysetSignatures(`${first}\n${second}`, [rootSpki, otherSpki])).toEqual(payload);
    const dual = `${first}\n${second}`;
    expect(await verifyKeysetSignatures(dual, [rootSpki])).toEqual(payload);
    expect(await verifyKeysetSignatures(dual, [otherSpki])).toEqual(payload);
    const repeated = `${first}\n${await sign(root.privateKey, payload)}`;
    await expect(verifyKeysetSignatures(repeated, [rootSpki, otherSpki])).rejects.toThrow(/不同根/);
    const unknown = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const third = await sign(unknown.privateKey, payload);
    await expect(verifyKeysetSignatures(`${second}\n${third}`, [rootSpki])).rejects.toThrow(/签名/);
    await expect(verifyKeysetSignatures(`${first}\n${third}`, [rootSpki, otherSpki])).rejects.toThrow(/签名/);
    await expect(verifyKeysetSignatures(`${first}\n${mismatched}`, [rootSpki])).rejects.toThrow(/payload/);
    await expect(verifyKeysetSignatures(await sign(other.privateKey, payload), [rootSpki])).rejects.toThrow(/签名/);
    const noneHeader = base64UrlEncode(utf8('{"alg":"none","typ":"ingot-keyset"}'));
    const none = `${noneHeader}.${base64UrlEncode(payload)}.${base64UrlEncode(new Uint8Array(64))}`;
    await expect(verifyKeysetSignatures(none, [rootSpki])).rejects.toThrow(/JWS 头/);
    expect(JWS_HEADER_JSON).toBe('{"alg":"ES256","typ":"ingot-keyset"}');

    const rsa = await crypto.subtle.generateKey(
      { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["encrypt", "decrypt"],
    );
    const rsaSpki = base64UrlEncode(new Uint8Array(await crypto.subtle.exportKey("spki", rsa.publicKey)));
    const now = 1_700_000_000;
    const body = (generation: number, expiresAt: number) =>
      utf8(JSON.stringify({
        version: 1,
        purpose: "transport-crypto",
        audience: "shared",
        generation,
        issuedAt: now,
        notBefore: now,
        expiresAt,
        activeKid: "k-active",
        keys: [{ kid: "k-active", suite: "RSA_AES256GCM", keyFormat: "SPKI_DER", publicKey: rsaSpki, status: "active" }],
      }));
    const current = await sign(root.privateKey, body(2, now + 3600));
    const verified = await verifyKeyset(current, [rootSpki], now);
    expect(verified.generation).toBe(2);
    expect(verified.activeKid).toBe("k-active");
    const expired = utf8(JSON.stringify({
      version: 1,
      purpose: "transport-crypto",
      audience: "shared",
      generation: 2,
      issuedAt: now - 10,
      notBefore: now - 10,
      expiresAt: now,
      activeKid: "k-active",
      keys: [{ kid: "k-active", suite: "RSA_AES256GCM", keyFormat: "SPKI_DER", publicKey: rsaSpki, status: "active" }],
    }));
    await expect(verifyKeyset(await sign(root.privateKey, expired), [rootSpki], now)).rejects.toThrow(/有效期/);
    await expect(verifyKeyset(current, [otherSpki], now)).rejects.toThrow(/签名/);
  });
});

async function sign(privateKey: CryptoKey, payload: Uint8Array): Promise<string> {
  const header = base64UrlEncode(utf8(JWS_HEADER_JSON));
  const body = base64UrlEncode(payload);
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, utf8(`${header}.${body}`)),
  );
  return `${header}.${body}.${base64UrlEncode(signature)}`;
}
