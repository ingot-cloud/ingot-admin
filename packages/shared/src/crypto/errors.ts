export class TransportCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransportCryptoError";
  }
}
