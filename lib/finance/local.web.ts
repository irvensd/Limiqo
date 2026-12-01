import { FinanceConflict, openEncryptedLedger, type FinanceCredentials, type SealedBook } from "./vault";

const storeName = "vault";
const recordKey = "ledger";
export const financeRequiresPassphrase = true;
let opening: Promise<IDBDatabase> | undefined;

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.crypto?.subtle || !globalThis.indexedDB) {
      reject(new Error("Encrypted Finance requires secure browser storage."));
      return;
    }
    const request = indexedDB.open("limiqo-finance", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
  }).catch((error: unknown) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

function read(db: IDBDatabase): Promise<SealedBook | null> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).get(recordKey);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
}

function write(db: IDBDatabase, expected: number | null, next: SealedBook): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const lookup = store.get(recordKey);
    let conflict = false;
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(conflict ? new FinanceConflict() : transaction.error);
    lookup.onsuccess = () => {
      if ((lookup.result?.revision ?? null) !== expected) {
        conflict = true;
        transaction.abort();
      } else {
        store.put(next, recordKey);
      }
    };
  });
}

function encode(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

export async function hasFinanceVault() {
  return Boolean(await read(await database()));
}

export async function openFinanceVault(credentials?: FinanceCredentials) {
  const db = await database();
  const current = await read(db);
  if (!credentials || (current && credentials.create) || (!current && !credentials.create)) throw new FinanceConflict();
  if (credentials.passphrase.length < 12) throw new Error("Use at least 12 characters for your passphrase.");
  const salt = current ? decode(current.salt ?? "") : crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new Error("Invalid Finance encryption metadata.");

  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey("raw", encoder.encode(credentials.passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return openEncryptedLedger(current, { write: (expected, next) => write(db, expected, next) }, {
    async seal(plain) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plain)));
      const combined = new Uint8Array(iv.length + ciphertext.length);
      combined.set(iv);
      combined.set(ciphertext, iv.length);
      return encode(combined);
    },
    async open(value) {
      const combined = decode(value);
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: combined.slice(0, 12) }, key, combined.slice(12));
        return new TextDecoder().decode(plain);
      } catch {
        throw new Error("Finance could not unlock with that passphrase.");
      }
    },
  }, encode(salt));
}
