const KDF_ITERATIONS = 600_000;
const VERSION = 1;

export interface SealedKey {
  v: number;
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** AES-256-GCM under a key stretched from the passphrase. The passphrase is never stored. */
export async function seal(plain: string, passphrase: string, iterations = KDF_ITERATIONS): Promise<SealedKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return { v: VERSION, iter: iterations, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) };
}

export class WrongPassphrase extends Error {
  constructor() {
    super('Wrong passphrase');
    this.name = 'WrongPassphrase';
  }
}

export async function unseal(sealed: SealedKey, passphrase: string): Promise<string> {
  const key = await deriveKey(passphrase, fromB64(sealed.salt), sealed.iter);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv) }, key, fromB64(sealed.ct));
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPassphrase();
  }
}

export function parseSealed(raw: unknown): SealedKey | null {
  if (typeof raw !== 'string' || raw.length > 20_000) return null;
  try {
    const v = JSON.parse(raw) as Partial<SealedKey>;
    const ok =
      v.v === VERSION &&
      typeof v.iter === 'number' &&
      v.iter >= 100_000 &&
      v.iter <= 5_000_000 &&
      [v.salt, v.iv, v.ct].every((x) => typeof x === 'string' && /^[A-Za-z0-9+/=]+$/.test(x as string));
    return ok ? (v as SealedKey) : null;
  } catch {
    return null;
  }
}
