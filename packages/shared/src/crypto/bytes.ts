import { TransportCryptoError } from "./errors";

export const MAX_FIELD_BYTES = 65535;

export function concat(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

/** 两字节大端长度加原始字节。 */
export function lp(value: Uint8Array): Uint8Array {
  if (value.length > MAX_FIELD_BYTES) {
    throw new TransportCryptoError("字段超过 65535 字节");
  }
  const out = new Uint8Array(2 + value.length);
  out[0] = (value.length >>> 8) & 0xff;
  out[1] = value.length & 0xff;
  out.set(value, 2);
  return out;
}

export function ascii(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code > 0x7f) throw new TransportCryptoError("字段不是 ASCII");
    bytes[i] = code;
  }
  return bytes;
}

export function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}
