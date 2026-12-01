import { pad } from "./helpers";
import { isDateKey } from "./task-timing";
import type { Task } from "./data";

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

export function scheduleBlock(scheduledFor?: string | null, estimateMinutes?: number | null) {
  if (!scheduledFor || !estimateMinutes) return null;
  const start = Date.parse(scheduledFor + ":00Z") / 60000;
  return { start, end: start + estimateMinutes };
}

export function formatScheduleBlock(scheduledFor: string, estimateMinutes?: number | null): string {
  const start = formatScheduleTime(scheduledFor);
  if (!estimateMinutes) return start;
  const finish = Number(scheduledFor.slice(11, 13)) * 60 + Number(scheduledFor.slice(14, 16)) + estimateMinutes;
  const dayOffset = Math.floor(finish / 1440);
  const clock = pad(Math.floor(finish / 60) % 24) + ":" + pad(finish % 60);
  const end = formatScheduleTime(scheduledFor.slice(0, 11) + clock);
  return start + "–" + end + (dayOffset ? " (+" + dayOffset + (dayOffset === 1 ? " day)" : " days)") : "");
}

export function scheduleConflicts(tasks: Task[], task: Task, scheduledFor: string) {
  const block = scheduleBlock(scheduledFor, task.estimateMinutes);
  if (!block) return [];
  return tasks.filter((other) => {
    if (other.id === task.id || other.done) return false;
    const booked = scheduleBlock(other.scheduledFor, other.estimateMinutes);
    return booked && booked.start < block.end && block.start < booked.end;
  });
}
