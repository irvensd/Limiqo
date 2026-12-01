import { createLedger, readLedger, type FinanceLedger } from "./ledger";

export type SealedBook = { revision: number; ciphertext: string; salt?: string };
export type FinanceCredentials = { passphrase: string; create: boolean };
export type FinanceSnapshot = { revision: number; ledger: FinanceLedger };
export type FinanceVault = {
  snapshot: FinanceSnapshot;
  save: (revision: number, ledger: FinanceLedger) => Promise<FinanceSnapshot>;
};
type Storage = { write: (expected: number | null, next: SealedBook) => Promise<void> };
type Cipher = { seal: (plain: string) => Promise<string>; open: (ciphertext: string) => Promise<string> };

export class FinanceConflict extends Error {
  constructor() { super("Finance changed elsewhere. Reopen it to load the latest entries."); }
}

export async function openEncryptedLedger(
  current: SealedBook | null,
  storage: Storage,
  cipher: Cipher,
  salt?: string,
): Promise<FinanceVault> {
  async function write(expected: number | null, ledger: FinanceLedger): Promise<FinanceSnapshot> {
    const snapshot = { revision: (expected ?? -1) + 1, ledger: readLedger(ledger) };
    const ciphertext = await cipher.seal(JSON.stringify(snapshot));
    await storage.write(expected, { revision: snapshot.revision, ciphertext, ...(salt ? { salt } : {}) });
    return snapshot;
  }

  if (!current) return { snapshot: await write(null, createLedger()), save: write };
  const stored = JSON.parse(await cipher.open(current.ciphertext)) as Partial<FinanceSnapshot>;
  if (!Number.isSafeInteger(stored.revision) || stored.revision !== current.revision) {
    throw new Error("Finance could not verify the saved version.");
  }
  return { snapshot: { revision: current.revision, ledger: readLedger(stored.ledger) }, save: write };
}
