import { isDateKey } from "../task-timing";
import { parseCents, type FinanceLedger, type Transaction, type TransactionKind } from "./ledger";

const columns = ["date", "title", "type", "amount", "account", "category"] as const;

function readRows(raw: string): string[][] {
  const source = raw.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let state: "plain" | "quoted" | "closed" = "plain";

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (state === "quoted") {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        state = "closed";
      } else {
        field += char;
      }
    } else if (char === "," || char === "\r" || char === "\n") {
      row.push(field);
      field = "";
      state = "plain";
      if (char !== ",") {
        rows.push(row);
        row = [];
        if (char === "\r" && source[index + 1] === "\n") index += 1;
      }
    } else if (state === "closed" || (char === '"' && field)) {
      throw new Error("Invalid CSV quotes near row " + (rows.length + 1) + ".");
    } else if (char === '"') {
      state = "quoted";
    } else {
      field += char;
    }
  }
  if (state === "quoted") throw new Error("The CSV ends inside a quoted field.");
  if (row.length || field || state === "closed") rows.push([...row, field]);
  return rows;
}

function needsSpreadsheetEscape(value: string) {
  return /^\s*[=+@'-]/.test(value) || /^[\r\t\n]/.test(value);
}

function writeCell(value: string) {
  const safe = needsSpreadsheetEscape(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function readCell(value: string) {
  return value.startsWith("'") && needsSpreadsheetEscape(value.slice(1)) ? value.slice(1).trim() : value.trim();
}

export function exportTransactions(ledger: FinanceLedger): string {
  const accounts = new Map(ledger.accounts.map(({ id, name }) => [id, name]));
  const categories = new Map(ledger.categories.map(({ id, name }) => [id, name]));
  const rows = ledger.transactions.map((item) => [
    item.date, item.title, item.kind,
    Math.floor(item.amountCents / 100) + "." + String(item.amountCents % 100).padStart(2, "0"),
    accounts.get(item.accountId)!, categories.get(item.categoryId)!, item.id,
  ]);
  return [[...columns, "id"], ...rows].map((row) => row.map(writeCell).join(",")).join("\r\n") + "\r\n";
}

type Match = { date: string; title: string; kind: TransactionKind; amountCents: number; account: string; category: string };
const normalized = (value: string) => value.toLowerCase();

function fingerprint(item: Match) {
  return JSON.stringify([item.date, normalized(item.title), item.kind, item.amountCents, normalized(item.account), normalized(item.category)]);
}

export function previewTransactions(raw: string, ledger: FinanceLedger, makeId: (prefix: string) => string) {
  const [head, ...rows] = readRows(raw);
  const fields = head?.map((field) => normalized(field.trim())) ?? [];
  if (!columns.every((field) => fields.includes(field)) || new Set(fields).size !== fields.length) {
    throw new Error("Use one column each for date, title, type, amount, account, and category.");
  }
  const index = new Map(fields.map((field, position) => [field, position]));
  const transactions: Transaction[] = [];
  const accounts = [...ledger.accounts];
  const categories = [...ledger.categories];
  const accountNames = new Map(accounts.map(({ id, name }) => [id, name]));
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const accountIds = new Map(accounts.map(({ id, name }) => [normalized(name), id]));
  const categoryKey = (kind: TransactionKind, name: string) => kind + ":" + normalized(name);
  const categoryIds = new Map(categories.map(({ id, name, kind }) => [categoryKey(kind, name), id]));
  const existing = new Set(ledger.transactions.map((item) => fingerprint({
    ...item, account: accountNames.get(item.accountId)!, category: categoryNames.get(item.categoryId)!,
  })));
  const seen = new Set(existing);
  const withoutIds = new Set<string>();
  const ids = new Set(ledger.transactions.map(({ id }) => id));
  const errors: { row: number; message: string }[] = [];
  let duplicates = 0;
  let income = 0n;
  let expenses = 0n;

  rows.forEach((row, position) => {
    if (row.every((cell) => !cell.trim())) return;
    const cell = (field: string) => readCell(row[index.get(field) ?? -1] ?? "");
    const date = cell("date");
    const kind = normalized(cell("type"));
    const amountCents = parseCents(cell("amount"));
    const title = cell("title");
    const account = cell("account");
    const category = cell("category");
    const id = cell("id");
    const namesValid = [title, account, category].every((name) => name && name.length <= 120);
    if (row.length !== fields.length || !isDateKey(date) || (kind !== "income" && kind !== "expense")
      || amountCents === null || !namesValid || id.length > 120) {
      errors.push({ row: position + 2, message: "Check the date, type, USD amount, and required names." });
      return;
    }
    const signature = fingerprint({ date, kind, title, amountCents, account, category });
    if (existing.has(signature) || (id ? ids.has(id) || withoutIds.has(signature) : seen.has(signature))) {
      duplicates += 1;
      return;
    }
    seen.add(signature);
    if (!id) withoutIds.add(signature);

    const accountName = normalized(account);
    let accountId = accountIds.get(accountName);
    if (!accountId) {
      accountId = makeId("account");
      accounts.push({ id: accountId, name: account });
      accountIds.set(accountName, accountId);
    }
    const key = categoryKey(kind, category);
    let categoryId = categoryIds.get(key);
    if (!categoryId) {
      categoryId = makeId("category");
      categories.push({ id: categoryId, name: category, kind });
      categoryIds.set(key, categoryId);
    }
    const txId = id || makeId("tx");
    ids.add(txId);
    transactions.push({ id: txId, title, kind, date, amountCents, accountId, categoryId });
    if (kind === "income") income += BigInt(amountCents);
    else expenses += BigInt(amountCents);
  });

  return {
    accounts, categories, transactions, errors, duplicates, income, expenses,
    newAccounts: accounts.length - ledger.accounts.length,
    newCategories: categories.length - ledger.categories.length,
  };
}

export type CsvPreview = ReturnType<typeof previewTransactions>;
