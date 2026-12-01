import type { Task } from "./data";

export const supportsDeviceReminders = false;

export async function enableDeviceReminders(): Promise<boolean> {
  return false;
}

export async function syncDeviceReminders(_tasks: Task[]): Promise<void> {}
