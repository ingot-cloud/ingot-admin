/**
 * 传输加密 h2。存在 `crypto` 即表示请求和响应都整体加密。
 */
export interface CryptoOption {
  /** 主动登录：加密口令前强制刷新清单，缓存不能代替这次刷新。 */
  refreshKeyset?: boolean;
}

export interface CryptoHeaderNames {
  md: string;
  kv: string;
  sk: string;
  no: string;
  ts: string;
  nh: string;
  tag: string;
}

export type SuiteName = "RSA_AES256GCM" | "SM2_SM4GCM";

export interface EnvelopeContext {
  suite: SuiteName;
  cek: Uint8Array;
  kid: string;
  nonce: Uint8Array;
  timestamp: string;
  requestContext: Uint8Array;
}

export interface TransportBinding {
  method: string;
  gatewayPath: string;
  rawQuery: string;
  bffContextVersion: string;
  plaintext: Uint8Array;
}

/** 明文协议错误码。认证通过前的正文不可信，不能把这些码当成业务成功。 */
export enum CryptoErrorCode {
  ConfigError = "crypto_config",
  TypeError = "crypto_type_error",
  SecretKeyError = "crypto_secret_key",
  DecryptError = "crypto_decrypt_error",
  EncryptError = "crypto_encrypt_error",
  HeaderMissing = "crypto_header_missing",
  KidUnknown = "crypto_kid_unknown",
  KeyUnwrapError = "crypto_key_unwrap_error",
  IntegrityError = "crypto_integrity_error",
  AlgUnsupported = "crypto_alg_unsupported",
  ReplayTsExpired = "replay_ts_expired",
  ReplayNonceDup = "replay_nonce_dup",
}

export const CRYPTO_MD = "h2";
export const CRYPTO_CONTENT_TYPE = "application/vnd.ingot.crypto";
export const JOSE_CONTENT_TYPE = "application/jose";
export const RESULT_UNKNOWN_CODE = "crypto_result_unknown";

export const DEFAULT_HEADER_NAMES: CryptoHeaderNames = {
  md: "In-Crypto-Md",
  kv: "In-Crypto-Kv",
  sk: "In-Crypto-Sk",
  no: "In-Crypto-No",
  ts: "In-Crypto-Ts",
  nh: "In-Crypto-Nh",
  tag: "In-Crypto-Tag",
};

export const SUITE_RSA = "RSA_AES256GCM" as const;
export const SUITE_SM = "SM2_SM4GCM" as const;
export const KEY_FORMAT_SPKI = "SPKI_DER";
export const KEY_FORMAT_SM2 = "SM2_UNCOMPRESSED";

export function contentKeyLength(suite: SuiteName): number {
  return suite === SUITE_RSA ? 32 : 16;
}

export function wrappedKeyLength(suite: SuiteName): number {
  return suite === SUITE_RSA ? 256 : 113;
}
