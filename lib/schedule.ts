import { pad } from "./helpers";
import { isDateKey } from "./task-timing";

export function isScheduledTime(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
    && isDateKey(value.slice(0, 10));
}

export function parseScheduleTime(value: string): string | null {
  const match = /^(\d{1,2})(?::([0-5]\d))?\s*([ap]\.?m\.?)?$/i.exec(value.trim());
  if (!match) return null;
  const [, hours, minutes, period] = match;
  const hour = Number(hours);
  if (!period) return minutes && hour < 24 ? `${pad(hour)}:${minutes}` : null;
  if (hour < 1 || hour > 12) return null;
  const afternoon = period[0].toLowerCase() === "p";
  return `${pad(hour % 12 + (afternoon ? 12 : 0))}:${minutes ?? "00"}`;
}

export function formatScheduleTime(scheduledFor: string): string {
  const hour = Number(scheduledFor.slice(11, 13));
  return `${hour % 12 || 12}:${scheduledFor.slice(14)} ${hour < 12 ? "AM" : "PM"}`;
}

function utcDay(day: string) {
  return new Date(`${day}T00:00:00.000Z`);
}

export function shiftCalendarDay(day: string, by: number): string {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().split("T")[0];
}

export function weekDates(day: string): string[] {
  const daysFromMonday = (utcDay(day).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => shiftCalendarDay(day, index - daysFromMonday));
}

export function formatCalendarDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return utcDay(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}
