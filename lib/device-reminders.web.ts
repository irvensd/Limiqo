import type { Task } from "./data";
import type { ReviewReminderSettings } from "./review-reminders";

export const supportsDeviceReminders = false;

export async function enableDeviceReminders(): Promise<boolean> {
  return false;
}

export async function syncDeviceReminders(_tasks: Task[], _reviews?: ReviewReminderSettings): Promise<void> {}

export async function syncReviewDeviceReminders(_settings: ReviewReminderSettings): Promise<void> {}
