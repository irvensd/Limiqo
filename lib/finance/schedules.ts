import type { FinanceCadence, FinanceLedger, FinanceSchedule } from "./ledger";
import { shiftCalendarDay } from "../schedule";
import { isDateKey } from "../task-timing";
import { localDateKey } from "../helpers";
import type { TaskReminder } from "../task-automation";

export const financeCadences = [
  { value: "weekly", title: "Weekly" },
  { value: "biweekly", title: "Every 2 weeks" },
  { value: "monthly", title: "Monthly" },
  { value: "yearly", title: "Yearly" },
] as const;

export function isFinanceCadence(value: unknown): value is FinanceCadence {
  return financeCadences.some((item) => item.value === value);
}

export function paymentDate(schedule: FinanceSchedule, index: number): string | null {
  const { firstDate, cadence } = schedule;
  let date: string;
  if (cadence === "weekly" || cadence === "biweekly") {
    date = shiftCalendarDay(firstDate, index * (cadence === "weekly" ? 7 : 14));
  } else {
    const anchor = new Date(firstDate + "T00:00:00Z");
    const day = anchor.getUTCDate();
    anchor.setUTCDate(1);
    anchor.setUTCMonth(anchor.getUTCMonth() + index * (cadence === "monthly" ? 1 : 12) + 1, 0);
    anchor.setUTCDate(Math.min(day, anchor.getUTCDate()));
    date = anchor.toISOString().split("T")[0];
  }
  return isDateKey(date) ? date : null;
}

function startingIndex(schedule: FinanceSchedule, day: string): number {
  const { firstDate, cadence } = schedule;
  if (day <= firstDate) return 0;
  if (cadence === "weekly" || cadence === "biweekly") {
    const days = (Date.parse(day) - Date.parse(firstDate)) / 86400000;
    return Math.floor(days / (cadence === "weekly" ? 7 : 14));
  }
  const months = (Number(day.slice(0, 4)) - Number(firstDate.slice(0, 4))) * 12
    + Number(day.slice(5, 7)) - Number(firstDate.slice(5, 7));
  return Math.floor(months / (cadence === "monthly" ? 1 : 12));
}

export function recordedPayments(ledger: FinanceLedger): Map<string, Set<string>> {
  const payments = new Map<string, Set<string>>();
  for (const { occurrence } of ledger.transactions) {
    if (!occurrence) continue;
    const dates = payments.get(occurrence.scheduleId) ?? new Set<string>();
    dates.add(occurrence.dueDate);
    payments.set(occurrence.scheduleId, dates);
  }
  return payments;
}

export function* expectedPayments(ledger: FinanceLedger, from: string, through: string) {
  const recorded = recordedPayments(ledger);
  for (const schedule of ledger.schedules) {
    if (schedule.paused) continue;
    const paid = recorded.get(schedule.id) ?? new Set<string>();
    let index = startingIndex(schedule, from);
    const first = paymentDate(schedule, index);
    if (first && first < from) index += 1;
    if (schedule.kind === "expense" && index > 0) {
      let overdue = index;
      for (const date of paid) {
        if (date >= schedule.firstDate && date < from && paymentDate(schedule, startingIndex(schedule, date)) === date) overdue -= 1;
      }
      if (overdue > 0) yield { schedule, date: from, count: overdue };
    }
    for (let date = paymentDate(schedule, index); date && date <= through; date = paymentDate(schedule, ++index)) {
      if (!paid.has(date)) yield { schedule, date, count: 1 };
    }
  }
}

export function nextPayment(schedule: FinanceSchedule, recorded?: ReadonlySet<string>): string | null {
  if (schedule.paused) return null;
  let index = 0;
  let date = paymentDate(schedule, index);
  while (date && recorded?.has(date)) date = paymentDate(schedule, ++index);
  return date;
}

export function recordPayment(ledger: FinanceLedger, scheduleId: string, dueDate: string, date: string, id: string): FinanceLedger {
  const schedule = ledger.schedules.find((item) => item.id === scheduleId);
  const recorded = recordedPayments(ledger).get(scheduleId);
  if (recorded?.has(dueDate)) return ledger;
  if (!schedule || nextPayment(schedule, recorded) !== dueDate || !isDateKey(date)) {
    throw new Error("The schedule changed. Review its next date and try again.");
  }
  const { title, kind, amountCents, accountId, categoryId } = schedule;
  return {
    ...ledger,
    transactions: [{ id, title, kind, amountCents, accountId, categoryId, date, occurrence: { scheduleId, dueDate } }, ...ledger.transactions],
  };
}

export function financeReminders(ledger: FinanceLedger, now: Date): TaskReminder[] {
  const today = localDateKey(now);
  const through = shiftCalendarDay(today, 60);
  const recorded = recordedPayments(ledger);
  const times = new Set<number>();
  for (const schedule of ledger.schedules) {
    if (schedule.paused || schedule.reminderDays === null) continue;
    const lead = schedule.reminderDays;
    const first = shiftCalendarDay(today, lead);
    const last = shiftCalendarDay(through, lead);
    let found = false;
    for (let index = startingIndex(schedule, first); ; index += 1) {
      const due = paymentDate(schedule, index);
      if (!due || (found && due > last)) break;
      if (due < first || recorded.get(schedule.id)?.has(due)) continue;
      const at = new Date(shiftCalendarDay(due, -lead) + "T09:00:00").getTime();
      if (at <= now.getTime()) continue;
      times.add(at);
      found = true;
    }
  }
  return [...times].sort((a, b) => a - b).map((at) => ({
    id: String(at), at, title: "Finance reminder", label: "Open Limiqo to review what’s due.",
  }));
}
