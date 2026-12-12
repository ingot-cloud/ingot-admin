import { ascii, concat, lp } from "./bytes";
import { TransportCryptoError } from "./errors";
import { CRYPTO_CONTENT_TYPE, CRYPTO_MD, type SuiteName } from "./types";

const LAYOUT = 0x02;
const MAX_QUERY_BYTES = 8 * 1024;
const MAX_HEADER_VALUE_BYTES = 8 * 1024;

export interface RequestContextInput {
  suite: SuiteName;
  kid: string;
  wrappedKey: Uint8Array;
  nonce: Uint8Array;
  timestamp: string;
  method: string;
  gatewayPath: string;
  rawQuery: string;
  bffContextVersion: string;
}

function boundedAscii(value: string, limit: number, label: string): Uint8Array {
  const bytes = ascii(value);
  if (bytes.length > limit) throw new TransportCryptoError(`${label}超过 8 KiB`);
  return bytes;
}

/** 请求方向 AEAD 的 AAD。布局字节是 0x02。 */
export function buildRequestContext(input: RequestContextInput): Uint8Array {
  if (input.nonce.length !== 16) throw new TransportCryptoError("nonce 必须是 16 字节");
  if (!/^(0|[1-9]\d*)$/u.test(input.timestamp)) {
    throw new TransportCryptoError("时间戳不是无前导零的十进制");
  }
  const headers = concat([
    lp(ascii("content-type")),
    lp(ascii(CRYPTO_CONTENT_TYPE)),
    lp(ascii("in-bff-context-version")),
    lp(boundedAscii(input.bffContextVersion, MAX_HEADER_VALUE_BYTES, "上下文版本")),
  ]);
  return concat([
    Uint8Array.of(LAYOUT),
    lp(ascii(CRYPTO_MD)),
    lp(ascii(input.suite)),
    lp(ascii(input.kid)),
    lp(input.wrappedKey),
    lp(input.nonce),
    lp(ascii(input.timestamp)),
    lp(ascii(input.method)),
    lp(ascii(input.gatewayPath)),
    lp(boundedAscii(input.rawQuery, MAX_QUERY_BYTES, "查询串")),
    lp(headers),
  ]);
}

export interface ResponseAadInput {
  digest: Uint8Array;
  status: number;
  kid: string;
  hint: string;
}

/** 响应 AAD。摘要是请求上下文的套件哈希，提示没有时长度为零。 */
export function buildResponseAad(input: ResponseAadInput): Uint8Array {
  if (input.digest.length !== 32) throw new TransportCryptoError("请求上下文摘要不是 32 字节");
  if (!Number.isInteger(input.status) || input.status < 100 || input.status > 599) {
    throw new TransportCryptoError("状态码超出范围");
  }
  return concat([
    Uint8Array.of(LAYOUT),
    lp(input.digest),
    lp(ascii(String(input.status))),
    lp(ascii(input.kid)),
    lp(ascii(input.hint)),
  ]);
}

/** HKDF info：布局、版本、套件、kid、nonce 和方向。 */
export function buildHkdfInfo(
  suite: SuiteName,
  kid: string,
  nonce: Uint8Array,
  direction: "req" | "resp",
): Uint8Array {
  if (nonce.length !== 16) throw new TransportCryptoError("nonce 必须是 16 字节");
  return concat([
    Uint8Array.of(LAYOUT),
    lp(ascii(CRYPTO_MD)),
    lp(ascii(suite)),
    lp(ascii(kid)),
    lp(nonce),
    lp(ascii(direction)),
  ]);
}
