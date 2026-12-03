import { isDateKey } from "../task-timing";
import { isFinanceCadence } from "./schedules";

export type TransactionKind = "income" | "expense";
export type FinanceCadence = "weekly" | "biweekly" | "monthly" | "yearly";
export type Account = {
  id: string;
  name: string;
  balance?: { date: string; amountCents: number };
  cashFlow?: boolean;
};
export type Category = Pick<Account, "id" | "name"> & { kind: TransactionKind };
export type FinanceEntry = {
  id: string;
  title: string;
  kind: TransactionKind;
  amountCents: number;
  accountId: string;
  categoryId: string;
};
export type FinanceSchedule = FinanceEntry & {
  firstDate: string;
  cadence: FinanceCadence;
  paused: boolean;
  reminderDays: number | null;
};
export type FinanceOccurrence = { scheduleId: string; dueDate: string };
export type Transaction = FinanceEntry & { date: string; occurrence?: FinanceOccurrence };
export type Debt = { id: string; name: string; balanceCents: number; aprBasisPoints: number; minimumCents: number };
export type SavingsGoal = { id: string; name: string; targetCents: number; savedCents: number; emergency: boolean };
export type Budget = { id: string; limitCents: number };
export type FinanceLedger = {
  version: 4;
  currency: "USD";
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  schedules: FinanceSchedule[];
  debts: Debt[];
  extraPaymentCents: number;
  savingsGoals: SavingsGoal[];
  budgets: Budget[];
};

export function createLedger(): FinanceLedger {
  return {
    version: 4, currency: "USD",
    accounts: [{ id: "cash", name: "Cash" }],
    categories: [
      { id: "paycheck", name: "Paycheck", kind: "income" },
      { id: "other-income", name: "Other income", kind: "income" },
      { id: "groceries", name: "Groceries", kind: "expense" },
      { id: "housing", name: "Housing", kind: "expense" },
      { id: "transport", name: "Transport", kind: "expense" },
      { id: "other-expense", name: "Other expense", kind: "expense" },
    ],
    transactions: [],
    schedules: [],
    debts: [],
    extraPaymentCents: 0,
    savingsGoals: [],
    budgets: [],
  };
}

export function parseCents(input: string, allowZero = false): number | null {
  const value = input.trim();
  if (!/^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null;
  const [dollars, fraction = ""] = value.split(".");
  const cents = BigInt(dollars || "0") * 100n + BigInt(fraction.padEnd(2, "0"));
  return (cents > 0n || allowZero) && cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

export function parseBalance(input: string): number | null {
  const value = input.trim();
  const negative = value.startsWith("-");
  const amount = parseCents(negative ? value.slice(1) : value, true);
  return amount === null ? null : negative && amount !== 0 ? -amount : amount;
}

export function formatMoney(cents: bigint | number): string {
  const value = BigInt(cents);
  const absolute = value < 0n ? -value : value;
  const dollars = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (value < 0n ? "-$" : "$") + dollars + "." + String(absolute % 100n).padStart(2, "0");
}

export function monthlyActivity(ledger: FinanceLedger, month: string, through?: string) {
  const transactions = ledger.transactions.filter((item) => item.date.slice(0, 7) === month && (!through || item.date <= through))
    .sort((a, b) => b.date.localeCompare(a.date));
  let income = 0n;
  let expenses = 0n;
  for (const item of transactions) {
    if (item.kind === "income") income += BigInt(item.amountCents);
    else expenses += BigInt(item.amountCents);
  }
  return { transactions, income, expenses, net: income - expenses };
}

function entries<T>(value: unknown, read: (row: Record<string, unknown>, id: string) => T): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid Finance records.");
  const ids = new Set<string>();
  return value.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid Finance entry.");
    const row = entry as Record<string, unknown>;
    const id = name(row.id);
    if (ids.has(id)) throw new Error("Duplicate Finance entry.");
    ids.add(id);
    return read(row, id);
  });
}

function name(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 120) throw new Error("Invalid Finance name.");
  return value.trim();
}

function kind(value: unknown): TransactionKind {
  if (value !== "income" && value !== "expense") throw new Error("Invalid transaction type.");
  return value;
}

function nonnegativeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid Finance amount.");
  return value;
}

export function readLedger(value: unknown): FinanceLedger {
  const book = value as (Partial<Omit<FinanceLedger, "version">> & { version?: unknown }) | null;
  if (!book || (book.version !== 1 && book.version !== 2 && book.version !== 3 && book.version !== 4) || book.currency !== "USD") {
    throw new Error("Unsupported Finance data.");
  }
  const accounts = entries(book.accounts, (row, id): Account => {
    const account: Account = { id, name: name(row.name) };
    if (book.version !== 4) return account;
    if (row.cashFlow !== undefined) {
      if (typeof row.cashFlow !== "boolean") throw new Error("Invalid account type.");
      account.cashFlow = row.cashFlow;
    }
    if (row.balance !== undefined) {
      const balance = row.balance as Partial<NonNullable<Account["balance"]>> | null;
      if (!balance || !isDateKey(balance.date) || typeof balance.amountCents !== "number" || !Number.isSafeInteger(balance.amountCents)) {
        throw new Error("Invalid account balance.");
      }
      account.balance = { date: balance.date, amountCents: balance.amountCents };
    }
    return account;
  });
  const accountIds = new Set(accounts.map(({ id }) => id));
  const categories = entries(book.categories, (row, id) => ({ id, name: name(row.name), kind: kind(row.kind) }));
  const categoryKinds = new Map(categories.map((item) => [item.id, item.kind]));
  function readEntry(row: Record<string, unknown>, id: string): FinanceEntry {
    const { amountCents } = row;
    const accountId = name(row.accountId);
    const categoryId = name(row.categoryId);
    const type = kind(row.kind);
    if (typeof amountCents !== "number" || !Number.isSafeInteger(amountCents) || amountCents < 1
      || !accountIds.has(accountId) || categoryKinds.get(categoryId) !== type) {
      throw new Error("Invalid Finance transaction.");
    }
    return { id, title: name(row.title), kind: type, amountCents, accountId, categoryId };
  }
  const schedules = entries(book.version === 1 ? [] : book.schedules, (row, id) => {
    const { firstDate, cadence, paused, reminderDays } = row;
    if (!isDateKey(firstDate) || !isFinanceCadence(cadence) || typeof paused !== "boolean"
      || (reminderDays !== null && (typeof reminderDays !== "number" || !Number.isInteger(reminderDays) || reminderDays < 0 || reminderDays > 30))) {
      throw new Error("Invalid Finance schedule.");
    }
    return { ...readEntry(row, id), firstDate, cadence, paused, reminderDays };
  });
  const scheduleKinds = new Map(schedules.map((item) => [item.id, item.kind]));
  const recorded = new Set<string>();
  const transactions = entries(book.transactions, (row, id) => {
    const { date } = row;
    if (!isDateKey(date)) throw new Error("Invalid Finance transaction.");
    const transaction: Transaction = { ...readEntry(row, id), date };
    if (row.occurrence !== undefined) {
      const occurrence = row.occurrence as Partial<FinanceOccurrence> | null;
      if (!occurrence || typeof occurrence.scheduleId !== "string" || !isDateKey(occurrence.dueDate)
        || scheduleKinds.get(occurrence.scheduleId) !== transaction.kind) throw new Error("Invalid scheduled payment.");
      const key = occurrence.scheduleId + ":" + occurrence.dueDate;
      if (recorded.has(key)) throw new Error("This scheduled payment was already recorded.");
      recorded.add(key);
      transaction.occurrence = { scheduleId: occurrence.scheduleId, dueDate: occurrence.dueDate };
    }
    return transaction;
  });
  const hasDebts = book.version === 3 || book.version === 4;
  const debts = entries(hasDebts ? book.debts : [], (row, id) => ({
    id,
    name: name(row.name),
    balanceCents: nonnegativeInteger(row.balanceCents),
    aprBasisPoints: nonnegativeInteger(row.aprBasisPoints),
    minimumCents: nonnegativeInteger(row.minimumCents),
  }));
  const extraPaymentCents = hasDebts ? nonnegativeInteger(book.extraPaymentCents) : 0;
  const savingsGoals = entries(book.version === 4 ? book.savingsGoals : [], (row, id): SavingsGoal => {
    const targetCents = nonnegativeInteger(row.targetCents);
    if (!targetCents || typeof row.emergency !== "boolean") throw new Error("Invalid savings goal.");
    return { id, name: name(row.name), targetCents, savedCents: nonnegativeInteger(row.savedCents), emergency: row.emergency };
  });
  const budgets = entries(book.version === 4 ? book.budgets : [], (row, id): Budget => {
    const limitCents = nonnegativeInteger(row.limitCents);
    if (!limitCents || categoryKinds.get(id) !== "expense") throw new Error("Invalid expense budget.");
    return { id, limitCents };
  });
  return { version: 4, currency: "USD", accounts, categories, transactions, schedules, debts, extraPaymentCents, savingsGoals, budgets };
}
