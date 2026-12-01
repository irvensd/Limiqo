import { isDateKey } from "../task-timing";
import { readLedger, type FinanceLedger } from "./ledger";
import { netWorth } from "./positions";

const format = "limiqo-finance-backup";
const version = 1;

export type BackupCipher = {
  salt: string;
  encrypt: (plaintext: string) => Promise<string>;
  decrypt: (ciphertext: string) => Promise<string>;
};

function sum<T>(rows: T[], select: (row: T) => number) {
  return rows.reduce((total, row) => total + BigInt(select(row)), 0n).toString();
}

function totalsFor(ledger: FinanceLedger, date: string) {
  const worth = netWorth(ledger, date);
  return {
    transactions: ledger.transactions.length,
    accounts: ledger.accounts.length,
    categories: ledger.categories.length,
    schedules: ledger.schedules.length,
    debts: ledger.debts.length,
    goals: ledger.savingsGoals.length,
    budgets: ledger.budgets.length,
    income: sum(ledger.transactions.filter((item) => item.kind === "income"), (item) => item.amountCents),
    expenses: sum(ledger.transactions.filter((item) => item.kind === "expense"), (item) => item.amountCents),
    assets: worth.assets.toString(),
    liabilities: worth.liabilities.toString(),
    netWorth: worth.net.toString(),
    savings: sum(ledger.savingsGoals, (item) => item.savedCents),
    goalsTarget: sum(ledger.savingsGoals, (item) => item.targetCents),
    budgetsLimit: sum(ledger.budgets, (item) => item.limitCents),
  };
}

export async function writeFinanceBackup(ledger: FinanceLedger, date: string, cipher: BackupCipher) {
  const verified = readLedger(ledger);
  const payload = { date, totals: totalsFor(verified, date), ledger: verified };
  const ciphertext = await cipher.encrypt(JSON.stringify(payload));
  return JSON.stringify({ format, version, salt: cipher.salt, ciphertext });
}

export async function readFinanceBackup(raw: string, getCipher: (salt: string) => Promise<BackupCipher>) {
  let file;
  try { file = JSON.parse(raw); } catch { throw new Error("Choose a Limiqo Finance backup file."); }
  if (file?.format !== format || file.version !== version || typeof file.salt !== "string" || !/^[\da-f]{32}$/.test(file.salt)
    || typeof file.ciphertext !== "string" || file.ciphertext.length < 40) {
    throw new Error("Choose a supported Limiqo Finance backup file.");
  }
  const cipher = await getCipher(file.salt);
  let decrypted;
  try {
    decrypted = JSON.parse(await cipher.decrypt(file.ciphertext));
  } catch {
    throw new Error("Couldn’t unlock the backup. Check the passphrase or choose another copy.");
  }
  if (!isDateKey(decrypted?.date)) throw new Error("The backup has an invalid date.");
  const ledger = readLedger(decrypted.ledger);
  const totals = totalsFor(ledger, decrypted.date);
  if (Object.entries(totals).some(([key, value]) => decrypted.totals?.[key] !== value)) {
    throw new Error("The backup totals didn’t match its records.");
  }
  return { ledger, date: decrypted.date, totals };
}

export type FinanceRestore = Awaited<ReturnType<typeof readFinanceBackup>>;
