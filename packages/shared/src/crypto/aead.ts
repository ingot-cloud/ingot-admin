import { openAesGcm, sealAesGcm } from "./aes-gcm";
import { TransportCryptoError } from "./errors";
import { deriveContentKey } from "./hkdf";
import { buildResponseAad } from "./context";
import { openSm4Gcm, sealSm4Gcm, sm3Digest } from "./sm";
import { requireSubtle } from "./provider";
import { toArrayBufferView } from "./buffer";
import { SUITE_RSA, type SuiteName } from "./types";

const MAX_WIRE_BYTES = 1024 * 1024;

export async function digestRequestContext(suite: SuiteName, requestContext: Uint8Array): Promise<Uint8Array> {
  if (suite === SUITE_RSA) {
    const digest = await requireSubtle().digest("SHA-256", toArrayBufferView(requestContext));
    return new Uint8Array(digest);
  }
  return sm3Digest(requestContext);
}

export async function sealContent(
  suite: SuiteName,
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  const wire = suite === SUITE_RSA
    ? await sealAesGcm(key, iv, aad, plaintext)
    : await sealSm4Gcm(key, iv, aad, plaintext);
  if (wire.length > MAX_WIRE_BYTES) throw new TransportCryptoError("密文超过 1 MiB");
  return wire;
}

export async function openContent(
  suite: SuiteName,
  key: Uint8Array,
  aad: Uint8Array,
  wire: Uint8Array,
): Promise<Uint8Array> {
  if (wire.length > MAX_WIRE_BYTES) throw new TransportCryptoError("密文超过 1 MiB");
  return suite === SUITE_RSA ? openAesGcm(key, aad, wire) : openSm4Gcm(key, aad, wire);
}

export async function openResponseWire(
  suite: SuiteName,
  cek: Uint8Array,
  requestKid: string,
  nonce: Uint8Array,
  requestContext: Uint8Array,
  status: number,
  responseKid: string,
  hint: string,
  wire: Uint8Array,
): Promise<Uint8Array> {
  const digest = await digestRequestContext(suite, requestContext);
  const aad = buildResponseAad({ digest, status, kid: responseKid, hint });
  const key = await deriveContentKey(suite, cek, requestKid, nonce, "resp");
  return openContent(suite, key, aad, wire);
}
