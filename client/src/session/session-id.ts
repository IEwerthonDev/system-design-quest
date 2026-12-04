type CryptoLike = Pick<Crypto, 'getRandomValues'> & { randomUUID?: () => string };

function resolveCrypto(): CryptoLike | undefined {
  return typeof globalThis.crypto === 'undefined' ? undefined : globalThis.crypto;
}

function uuidFromBytes(bytes: Uint8Array): string {
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateSessionId(cryptoImpl: CryptoLike | undefined = resolveCrypto()): string {
  if (cryptoImpl?.randomUUID) {
    return cryptoImpl.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoImpl?.getRandomValues) {
    cryptoImpl.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return uuidFromBytes(bytes);
}
