import { isDateKey } from "../task-timing";
import { isFinanceCadence } from "./schedules";

export type TransactionKind = "income" | "expense";
export type FinanceCadence = "weekly" | "biweekly" | "monthly" | "yearly";
export type Account = { id: string; name: string };
export type Category = Account & { kind: TransactionKind };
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
export type FinanceLedger = {
  version: 3;
  currency: "USD";
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  schedules: FinanceSchedule[];
  debts: Debt[];
  extraPaymentCents: number;
};

export function createLedger(): FinanceLedger {
  return {
    version: 3, currency: "USD",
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
  };
}

export function parseCents(input: string, allowZero = false): number | null {
  const value = input.trim();
  if (!/^(?:\d{1,14}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null;
  const [dollars, fraction = ""] = value.split(".");
  const cents = BigInt(dollars || "0") * 100n + BigInt(fraction.padEnd(2, "0"));
  return (cents > 0n || allowZero) && cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

export function formatMoney(cents: bigint | number): string {
  const value = BigInt(cents);
  const absolute = value < 0n ? -value : value;
  const dollars = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (value < 0n ? "-$" : "$") + dollars + "." + String(absolute % 100n).padStart(2, "0");
}

export function monthlyActivity(ledger: FinanceLedger, month: string) {
  const transactions = ledger.transactions.filter((item) => item.date.slice(0, 7) === month)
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
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid debt details.");
  return value;
}

export function readLedger(value: unknown): FinanceLedger {
  const book = value as (Partial<Omit<FinanceLedger, "version">> & { version?: unknown }) | null;
  if (!book || (book.version !== 1 && book.version !== 2 && book.version !== 3) || book.currency !== "USD") {
    throw new Error("Unsupported Finance data.");
  }
  const accounts = entries(book.accounts, (row, id) => ({ id, name: name(row.name) }));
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
  const debts = entries(book.version === 3 ? book.debts : [], (row, id) => ({
    id,
    name: name(row.name),
    balanceCents: nonnegativeInteger(row.balanceCents),
    aprBasisPoints: nonnegativeInteger(row.aprBasisPoints),
    minimumCents: nonnegativeInteger(row.minimumCents),
  }));
  const extraPaymentCents = book.version === 3 ? nonnegativeInteger(book.extraPaymentCents) : 0;
  return { version: 3, currency: "USD", accounts, categories, transactions, schedules, debts, extraPaymentCents };
}
