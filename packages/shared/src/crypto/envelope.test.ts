import { afterEach, expect, it, vi } from "vitest";
import { base64Decode, base64Encode } from "./base64";
import { toArrayBufferView } from "./buffer";
import { createEnvelopeSession } from "./envelope";
import { KeyStore } from "./key-store";
import { DEFAULT_HEADER_NAMES } from "./types";

afterEach(() => vi.unstubAllGlobals());

it("同一版本更换公钥后，主动登录创建的信封能由新密钥对正确解包", async () => {
  vi.stubGlobal("isSecureContext", true);
  const generate = () =>
    crypto.subtle.generateKey(
      {
        name: "RSA-OAEP",
        hash: "SHA-256",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      false,
      ["encrypt", "decrypt"],
    );
  let pair = await generate();
  const store = new KeyStore(async () => [
    {
      kid: "same-version",
      active: true,
      alg: "RSA-OAEP-256",
      publicKey: base64Encode(
        new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey)),
      ),
    },
  ]);
  await store.getActiveKey();
  pair = await generate();

  const envelope = await createEnvelopeSession(store, DEFAULT_HEADER_NAMES, true);
  const wrapped = base64Decode(envelope.headers[DEFAULT_HEADER_NAMES.sk]);
  const result = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    pair.privateKey,
    toArrayBufferView(wrapped),
  );
  expect(new Uint8Array(result)).toEqual(envelope.context.cek);
});
