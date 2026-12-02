import type { RepeatFrequency, Task, TaskAutomation, TaskPlanning } from "./data";
import { localDateKey } from "./helpers";
import { shiftCalendarDay } from "./schedule";
import { isDateKey } from "./task-timing";

export const emptyPlanning: TaskPlanning = { repeat: null, scheduleReminder: null, deadlineReminder: null };

export function isRepeat(value: unknown): value is RepeatFrequency {
  return value === "daily" || value === "weekly" || value === "monthly";
}

export function isReminderLead(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10080;
}

function isMonthDay(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 31;
}

export function readTaskAutomation(value: unknown): TaskAutomation | null {
  if (value == null) return null;
  const row = value as Partial<TaskAutomation>;
  if (typeof value !== "object" || (row.repeat !== null && !isRepeat(row.repeat))
    || (row.scheduleReminder !== null && !isReminderLead(row.scheduleReminder))
    || (row.deadlineReminder !== null && !isReminderLead(row.deadlineReminder))
    || (row.scheduleDay !== null && !isMonthDay(row.scheduleDay))
    || (row.deadlineDay !== null && !isMonthDay(row.deadlineDay))
    || (row.nextId !== null && (typeof row.nextId !== "string" || !row.nextId))) {
    throw new Error("A task has invalid repeat or reminder settings.");
  }
  const { repeat, scheduleReminder, deadlineReminder, scheduleDay, deadlineDay, nextId } = row as TaskAutomation;
  return { repeat, scheduleReminder, deadlineReminder, scheduleDay, deadlineDay, nextId };
}

export function updateTaskAutomation(previous: Task, next: Task, planning = previous.automation ?? emptyPlanning): Task {
  if (!previous.automation && planning === emptyPlanning) return next;
  const { scheduledFor, dueDate } = next;
  const repeat = isRepeat(planning.repeat) && (scheduledFor || dueDate) ? planning.repeat : null;
  const scheduleReminder = scheduledFor && isReminderLead(planning.scheduleReminder) ? planning.scheduleReminder : null;
  const deadlineReminder = dueDate && isReminderLead(planning.deadlineReminder) ? planning.deadlineReminder : null;
  const nextId = previous.automation?.nextId ?? null;
  if (!repeat && scheduleReminder === null && deadlineReminder === null && !nextId) {
    return previous.automation ? { ...next, automation: null } : next;
  }
  const keepAnchor = repeat === previous.automation?.repeat;
  return {
    ...next,
    automation: {
      repeat, scheduleReminder, deadlineReminder, nextId,
      scheduleDay: repeat && scheduledFor
        ? (keepAnchor && scheduledFor.slice(0, 10) === previous.scheduledFor?.slice(0, 10)
          ? previous.automation?.scheduleDay : null) ?? Number(scheduledFor.slice(8, 10))
        : null,
      deadlineDay: repeat && dueDate
        ? (keepAnchor && dueDate === previous.dueDate ? previous.automation?.deadlineDay : null) ?? Number(dueDate.slice(8, 10))
        : null,
    },
  };
}

function monthOffset(day: string, steps: number, anchor: number): string {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + steps + 1, 0);
  date.setUTCDate(Math.min(anchor, date.getUTCDate()));
  return date.toISOString().split("T")[0];
}

export function nextTaskOccurrence(task: Task, now: Date, id: string, order: number): Task | null {
  const automation = task.automation;
  if (!automation?.repeat || automation.nextId) return null;
  const scheduledDay = task.scheduledFor?.slice(0, 10);
  const anchors = [scheduledDay, task.dueDate].filter((day): day is string => Boolean(day)).sort();
  if (!anchors.length) return null;
  const first = anchors[0];
  const today = localDateKey(now);
  const frequency = automation.repeat;
  let steps = 1;
  const interval = frequency === "weekly" ? 7 : 1;

  if (frequency === "monthly") {
    const monthsApart = (Number(today.slice(0, 4)) - Number(first.slice(0, 4))) * 12
      + Number(today.slice(5, 7)) - Number(first.slice(5, 7));
    steps = Math.max(1, monthsApart);
    const anchor = (first === scheduledDay ? automation.scheduleDay : automation.deadlineDay) ?? Number(first.slice(8));
    if (monthOffset(first, steps, anchor) <= today) steps += 1;
  } else {
    const daysApart = (Date.parse(today) - Date.parse(first)) / 86400000;
    steps = Math.max(1, Math.floor(daysApart / interval) + 1);
  }
  const shift = (day: string, anchor: number | null) => frequency === "monthly"
    ? monthOffset(day, steps, anchor ?? Number(day.slice(8)))
    : shiftCalendarDay(day, steps * interval);
  const nextDeadline = task.dueDate ? shift(task.dueDate, automation.deadlineDay) : null;
  const nextSchedule = scheduledDay ? shift(scheduledDay, automation.scheduleDay) : null;
  if ((nextDeadline && !isDateKey(nextDeadline)) || (nextSchedule && !isDateKey(nextSchedule))) return null;
  const { timeSpentMinutes: _previous, ...template } = task;
  return {
    ...template, id, order, today: false, done: false, completedAt: null,
    dueDate: nextDeadline,
    scheduledFor: task.scheduledFor && nextSchedule ? nextSchedule + task.scheduledFor.slice(10) : null,
    automation: { ...automation, nextId: null },
  };
}

export type TaskReminder = { id: string; title: string; label: string; at: number };

export function taskReminders(tasks: Task[]): TaskReminder[] {
  return tasks.flatMap((task) => {
    if (task.done || !task.automation) return [];
    const reminders: TaskReminder[] = [];
    const add = (kind: string, when: string | null | undefined, lead: number | null, label: string) => {
      if (when && lead !== null) {
        const at = new Date(when + ":00").getTime() - lead * 60000;
        if (Number.isFinite(at)) reminders.push({ id: task.id + "-" + kind, title: task.title, label, at });
      }
    };
    add("schedule", task.scheduledFor, task.automation.scheduleReminder, "Scheduled task reminder");
    add("deadline", task.dueDate ? task.dueDate + "T09:00" : null, task.automation.deadlineReminder, "Task deadline reminder");
    return reminders;
  }).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
