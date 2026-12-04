import type { ByokConfig } from './providers';

const STORAGE_KEY = 'sdq-byok';
const DB_NAME = 'sdq-byok';
const STORE = 'keys';
const WRAP_ID = 'wrap';

export interface KeyVault {
  load(): Promise<ByokConfig | null>;
  save(config: ByokConfig, remember: boolean): Promise<void>;
  clear(): Promise<void>;
  isRemembered(): boolean;
}

interface SealedRecord {
  iv: string;
  data: string;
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

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

/** A non-extractable AES-GCM key that never leaves IndexedDB, so the stored API key is unreadable as plain text. */
async function wrappingKey(): Promise<CryptoKey> {
  const existing = await idb<CryptoKey | undefined>('readonly', (s) => s.get(WRAP_ID) as IDBRequest<CryptoKey | undefined>);
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await idb('readwrite', (s) => s.put(key, WRAP_ID));
  return key;
}

function canSeal(): boolean {
  return typeof indexedDB !== 'undefined' && typeof crypto !== 'undefined' && !!crypto.subtle;
}

async function seal(plain: string): Promise<SealedRecord> {
  const key = await wrappingKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return { iv: toB64(iv), data: toB64(data) };
}

async function unseal(record: SealedRecord): Promise<string> {
  const key = await wrappingKey();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(record.iv) }, key, fromB64(record.data));
  return new TextDecoder().decode(plain);
}

function parseConfig(raw: string | null): ByokConfig | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as ByokConfig;
    return typeof value?.apiKey === 'string' && typeof value?.provider === 'string' ? value : null;
  } catch {
    return null;
  }
}

export function createKeyVault(session: Storage = sessionStorage, persistent: Storage = localStorage): KeyVault {
  return {
    async load() {
      const fromSession = parseConfig(session.getItem(STORAGE_KEY));
      if (fromSession) return fromSession;
      const sealed = persistent.getItem(STORAGE_KEY);
      if (!sealed || !canSeal()) return null;
      try {
        return parseConfig(await unseal(JSON.parse(sealed) as SealedRecord));
      } catch {
        persistent.removeItem(STORAGE_KEY);
        return null;
      }
    },
    async save(config, remember) {
      const raw = JSON.stringify(config);
      if (remember && canSeal()) {
        persistent.setItem(STORAGE_KEY, JSON.stringify(await seal(raw)));
        session.removeItem(STORAGE_KEY);
      } else {
        session.setItem(STORAGE_KEY, raw);
        persistent.removeItem(STORAGE_KEY);
      }
    },
    async clear() {
      session.removeItem(STORAGE_KEY);
      persistent.removeItem(STORAGE_KEY);
    },
    isRemembered() {
      return persistent.getItem(STORAGE_KEY) != null;
    },
  };
}
