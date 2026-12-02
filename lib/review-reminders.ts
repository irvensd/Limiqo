import { parseScheduleTime } from "./schedule";
import type { TaskReminder } from "./task-automation";

type DailyReminder = { enabled: boolean; time: string };
type WeeklyReminder = DailyReminder & { weekday: number };
export type ReviewReminderSettings = { daily: DailyReminder; weekly: WeeklyReminder };

type ReminderTime = Pick<TaskReminder, "title" | "label"> & { hour: number; minute: number };
type ReviewReminderSchedule = ReminderTime & ({ kind: "daily" } | { kind: "weekly"; weekday: number });

export const reviewReminderPrefix = "limiqo-review-";

export function defaultReviewReminders(): ReviewReminderSettings {
  return { daily: { enabled: false, time: "20:00" }, weekly: { enabled: false, time: "18:00", weekday: 1 } };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid review reminder settings.");
  return value as Record<string, unknown>;
}

function readDaily(value: unknown): DailyReminder {
  const { enabled, time } = record(value);
  if (typeof enabled !== "boolean" || typeof time !== "string" || parseScheduleTime(time) !== time) {
    throw new Error("Invalid review reminder time.");
  }
  return { enabled, time };
}

export function readReviewReminders(value: unknown): ReviewReminderSettings {
  if (value === undefined) return defaultReviewReminders();
  const { daily, weekly } = record(value);
  const { weekday } = record(weekly);
  if (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
    throw new Error("Invalid weekly review reminder day.");
  }
  return { daily: readDaily(daily), weekly: { ...readDaily(weekly), weekday } };
}

export function reviewReminderSchedules(settings: ReviewReminderSettings): ReviewReminderSchedule[] {
  const schedules: ReviewReminderSchedule[] = [];
  const time = (value: string) => ({ hour: Number(value.slice(0, 2)), minute: Number(value.slice(3, 5)) });
  if (settings.daily.enabled) {
    schedules.push({ kind: "daily", title: "Limiqo", label: "Daily review reminder", ...time(settings.daily.time) });
  }
  if (settings.weekly.enabled) {
    schedules.push({
      kind: "weekly", title: "Limiqo", label: "Weekly review reminder",
      ...time(settings.weekly.time), weekday: settings.weekly.weekday,
    });
  }
  return schedules;
}

export function nextReviewNotices(settings: ReviewReminderSettings, after: number): TaskReminder[] {
  const local = new Date(after);
  return reviewReminderSchedules(settings).map((schedule) => {
    const { kind, title, label, hour, minute } = schedule;
    const offset = kind === "weekly" ? (schedule.weekday - 1 - local.getDay() + 7) % 7 : 0;
    const timeOnDay = (days: number) => +new Date(local.getFullYear(), local.getMonth(), local.getDate() + days, hour, minute);
    const first = timeOnDay(offset);
    return { id: "review-" + kind, title, label, at: first > after ? first : timeOnDay(offset + (kind === "weekly" ? 7 : 1)) };
  });
}
