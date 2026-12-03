import { shiftCalendarDay } from "../schedule";
import type { FinanceLedger, TransactionKind } from "./ledger";
import { expectedPayments } from "./schedules";

export function balancesAt(ledger: FinanceLedger, date: string) {
  const snapshots = new Map(ledger.accounts.map(({ id, balance }) => [id, balance && balance.date <= date ? balance : undefined]));
  const amounts = new Map([...snapshots].map(([id, balance]) => [id, BigInt(balance?.amountCents ?? 0)]));
  for (const item of ledger.transactions) {
    const baseline = snapshots.get(item.accountId);
    if (item.date > date || (baseline && item.date <= baseline.date)) continue;
    const amount = BigInt(item.amountCents);
    amounts.set(item.accountId, amounts.get(item.accountId)! + (item.kind === "income" ? amount : -amount));
  }
  return amounts;
}

export function netWorth(ledger: FinanceLedger, date: string) {
  const balances = balancesAt(ledger, date);
  let assets = 0n;
  let liabilities = ledger.debts.reduce((total, debt) => total + BigInt(debt.balanceCents), 0n);
  for (const balance of balances.values()) {
    if (balance >= 0n) assets += balance;
    else liabilities -= balance;
  }
  return { balances, assets, liabilities, net: assets - liabilities };
}

type Activity = {
  date: string;
  kind: TransactionKind;
  accountId: string;
  categoryId: string;
  amount: bigint;
};

function* expectedActivity(ledger: FinanceLedger, today: string, through: string): Generator<Activity> {
  for (const item of ledger.transactions) {
    if (item.date > today && item.date <= through) yield { ...item, amount: BigInt(item.amountCents) };
  }
  for (const { schedule, date, count } of expectedPayments(ledger, today, through)) {
    yield { ...schedule, date, amount: BigInt(schedule.amountCents) * BigInt(count) };
  }
}

export function cashPositionAt(ledger: FinanceLedger, date: string) {
  const accountIds = new Set(ledger.accounts.filter((account) => account.cashFlow !== false).map(({ id }) => id));
  const balances = balancesAt(ledger, date);
  let balance = 0n;
  for (const id of accountIds) balance += balances.get(id)!;
  return { accountIds, balance };
}

export function cashForecast(ledger: FinanceLedger, today: string) {
  const through = shiftCalendarDay(today, 29);
  const { accountIds: cashIds, balance: starting } = cashPositionAt(ledger, today);
  const days = new Map<string, { income: bigint; expenses: bigint }>();
  for (const item of expectedActivity(ledger, today, through)) {
    if (!cashIds.has(item.accountId)) continue;
    const day = days.get(item.date) ?? { income: 0n, expenses: 0n };
    if (item.kind === "income") day.income += item.amount;
    else day.expenses += item.amount;
    days.set(item.date, day);
  }
  let projected = starting;
  const timeline = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, activity]) => {
    projected += activity.income - activity.expenses;
    return { date, ...activity, balance: projected };
  });
  const firstShortfall = starting < 0n ? { date: today, balance: starting } : timeline.find((day) => day.balance < 0n);
  return { through, starting, projected, firstShortfall, timeline, cashAccounts: cashIds.size };
}

export function monthlyBudgets(ledger: FinanceLedger, today: string) {
  const month = today.slice(0, 7);
  const date = new Date(today + "T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  const monthEnd = date.toISOString().slice(0, 10);
  const actual = new Map<string, bigint>();
  const expected = new Map<string, bigint>();
  for (const item of ledger.transactions) {
    if (item.kind === "expense" && item.date.startsWith(month) && item.date <= today) {
      actual.set(item.categoryId, (actual.get(item.categoryId) ?? 0n) + BigInt(item.amountCents));
    }
  }
  for (const item of expectedActivity(ledger, today, monthEnd)) {
    if (item.kind === "expense") expected.set(item.categoryId, (expected.get(item.categoryId) ?? 0n) + item.amount);
  }
  return ledger.budgets.map(({ id, limitCents }) => {
    const limit = BigInt(limitCents);
    const spent = actual.get(id) ?? 0n;
    const projected = spent + (expected.get(id) ?? 0n);
    return { id, limit, spent, projected, remaining: limit - spent, projectedRemaining: limit - projected };
  });
}
