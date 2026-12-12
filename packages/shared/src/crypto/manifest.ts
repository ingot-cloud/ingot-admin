import { base64UrlDecode } from "./base64";
import { verifyKeysetSignatures } from "./jws";
import { TransportCryptoError } from "./errors";
import {
  KEY_FORMAT_SM2,
  KEY_FORMAT_SPKI,
  SUITE_RSA,
  SUITE_SM,
  type SuiteName,
} from "./types";

const DOCUMENT_FIELDS = [
  "version",
  "purpose",
  "audience",
  "generation",
  "issuedAt",
  "notBefore",
  "expiresAt",
  "activeKid",
  "keys",
] as const;

const KEY_FIELDS = ["kid", "suite", "keyFormat", "publicKey", "status"] as const;
const KID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/u;

export interface ManifestKey {
  kid: string;
  suite: SuiteName;
  keyFormat: string;
  publicKey: Uint8Array;
  status: "active" | "accept";
}

export interface VerifiedKeyset {
  generation: number;
  activeKid: string;
  issuedAt: number;
  notBefore: number;
  expiresAt: number;
  payload: Uint8Array;
  keys: ManifestKey[];
  expired: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactFields(value: Record<string, unknown>, fields: readonly string[], label: string): void {
  const keys = Object.keys(value);
  if (keys.length !== fields.length || fields.some((field) => !Object.prototype.hasOwnProperty.call(value, field))) {
    throw new TransportCryptoError(`${label}字段不符合约定`);
  }
}

function text(value: Record<string, unknown>, field: string): string {
  const item = value[field];
  if (typeof item !== "string" || item.length === 0) {
    throw new TransportCryptoError(`${field} 不是文本`);
  }
  return item;
}

function integer(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new TransportCryptoError(`${field} 不是安全整数`);
  }
  return value;
}

function readKey(value: unknown): ManifestKey {
  if (!isRecord(value)) throw new TransportCryptoError("清单密钥不是对象");
  exactFields(value, KEY_FIELDS, "清单密钥");
  const kid = text(value, "kid");
  if (!KID_PATTERN.test(kid)) throw new TransportCryptoError("清单 kid 无效");
  const suiteName = text(value, "suite");
  const keyFormat = text(value, "keyFormat");
  const suite = suiteOf(suiteName, keyFormat);
  let publicKey: Uint8Array;
  try {
    publicKey = base64UrlDecode(text(value, "publicKey"));
  } catch (error) {
    if (error instanceof TransportCryptoError) throw error;
    throw new TransportCryptoError("清单公钥不是严格 base64url");
  }
  if (suite === SUITE_SM && (publicKey.length !== 65 || publicKey[0] !== 0x04)) {
    throw new TransportCryptoError("SM2 公钥不是 65 字节未压缩点");
  }
  const status = text(value, "status");
  if (status !== "active" && status !== "accept") {
    throw new TransportCryptoError("密钥状态无效");
  }
  return { kid, suite, keyFormat, publicKey, status };
}

function suiteOf(suite: string, keyFormat: string): SuiteName {
  if (suite === SUITE_RSA && keyFormat === KEY_FORMAT_SPKI) return SUITE_RSA;
  if (suite === SUITE_SM && keyFormat === KEY_FORMAT_SM2) return SUITE_SM;
  throw new TransportCryptoError("套件和公钥格式不匹配");
}

export async function verifyKeyset(
  jose: string,
  roots: readonly Uint8Array[],
  nowSeconds: number,
  options?: { allowExpired?: boolean },
): Promise<VerifiedKeyset> {
  const payload = await verifyKeysetSignatures(jose, roots);
  let textBody: string;
  try {
    textBody = new TextDecoder("utf-8", { fatal: true }).decode(payload);
  } catch {
    throw new TransportCryptoError("清单 payload 不是 UTF-8");
  }
  if (textBody.charCodeAt(0) === 0xfeff) throw new TransportCryptoError("清单 payload 含 BOM");
  let parsed: unknown;
  try {
    parsed = JSON.parse(textBody) as unknown;
  } catch {
    throw new TransportCryptoError("清单 payload 无法解析");
  }
  if (!isRecord(parsed)) throw new TransportCryptoError("清单 payload 不是单个 JSON 对象");
  exactFields(parsed, DOCUMENT_FIELDS, "清单");
  if (parsed.version !== 1) throw new TransportCryptoError("清单版本不是 1");
  if (parsed.purpose !== "transport-crypto") throw new TransportCryptoError("清单用途不正确");
  if (parsed.audience !== "shared") throw new TransportCryptoError("清单受众不正确");
  const generation = integer(parsed.generation, "generation");
  if (generation < 1) throw new TransportCryptoError("清单世代无效");
  const issuedAt = integer(parsed.issuedAt, "issuedAt");
  const notBefore = integer(parsed.notBefore, "notBefore");
  const expiresAt = integer(parsed.expiresAt, "expiresAt");
  if (issuedAt > notBefore || notBefore >= expiresAt) {
    throw new TransportCryptoError("清单时间无效");
  }
  const activeKid = text(parsed, "activeKid");
  if (!KID_PATTERN.test(activeKid)) throw new TransportCryptoError("activeKid 格式无效");
  if (!Array.isArray(parsed.keys) || parsed.keys.length === 0 || parsed.keys.length > 16) {
    throw new TransportCryptoError("清单密钥数量无效");
  }
  const keys = parsed.keys.map((item) => readKey(item));
  const seen = new Set<string>();
  let active = 0;
  for (const key of keys) {
    if (seen.has(key.kid)) throw new TransportCryptoError("清单 kid 重复");
    seen.add(key.kid);
    if (key.status === "active") {
      active += 1;
      if (key.kid !== activeKid) throw new TransportCryptoError("活动密钥和 activeKid 不一致");
    }
  }
  if (active !== 1 || !seen.has(activeKid)) {
    throw new TransportCryptoError("活动密钥不是恰好一把");
  }
  const expired = nowSeconds < notBefore || nowSeconds >= expiresAt;
  if (expired && !options?.allowExpired) throw new TransportCryptoError("清单不在有效期内");
  return {
    generation,
    activeKid,
    issuedAt,
    notBefore,
    expiresAt,
    payload,
    keys,
    expired,
  };
}
