import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { decode, encode } from "@stablelib/utf8";
import { FinanceConflict, openEncryptedLedger, type FinanceCredentials, type SealedBook } from "./vault";

const keyName = "limiqo.finance.v1";
const keyOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY, keychainService: keyName };
export const financeRequiresPassphrase = false;

let opening: Promise<SQLiteDatabase> | undefined;

function database() {
  opening ??= (async () => {
    const db = await openDatabaseAsync("limiqo-finance.db");
    try {
      await db.execAsync(`PRAGMA busy_timeout = 5000;
        CREATE TABLE IF NOT EXISTS finance_vault (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          revision INTEGER NOT NULL CHECK (revision >= 0),
          ciphertext TEXT NOT NULL
        );`);
      return db;
    } catch (error) {
      await db.closeAsync();
      throw error;
    }
  })().catch((error: unknown) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

export async function hasFinanceVault() {
  const db = await database();
  return Boolean(await db.getFirstAsync("SELECT id FROM finance_vault WHERE id = 1"));
}

export async function openFinanceVault(_credentials?: FinanceCredentials) {
  const db = await database();
  let current: SealedBook | null = null;
  let key: AESEncryptionKey | undefined;
  await db.withExclusiveTransactionAsync(async (transaction) => {
    await transaction.execAsync("PRAGMA busy_timeout = 5000; UPDATE finance_vault SET revision = revision WHERE id = 1;");
    current = await transaction.getFirstAsync<SealedBook>("SELECT revision, ciphertext FROM finance_vault WHERE id = 1");
    const saved = await SecureStore.getItemAsync(keyName, keyOptions);
    if (saved) {
      key = await AESEncryptionKey.import(saved, "base64");
      return;
    }
    if (current) throw new Error("Finance key unavailable.");
    key = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(keyName, await key.encoded("base64"), keyOptions);
  });
  if (!key) throw new Error("Finance key unavailable.");
  const activeKey = key;
  return openEncryptedLedger(current, {
    async write(expected, next) {
      const result = expected === null
        ? await db.runAsync("INSERT OR IGNORE INTO finance_vault VALUES (1, ?, ?)", next.revision, next.ciphertext)
        : await db.runAsync("UPDATE finance_vault SET revision = ?, ciphertext = ? WHERE id = 1 AND revision = ?",
          next.revision, next.ciphertext, expected);
      if (result.changes !== 1) throw new FinanceConflict();
    },
  }, {
    async seal(plain) {
      const sealed = await aesEncryptAsync(encode(plain), activeKey);
      return sealed.combined("base64");
    },
    async open(ciphertext) {
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(ciphertext), activeKey);
      return decode(plain);
    },
  });
}
