import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { Task } from "./data";
import { taskReminders, type TaskReminder } from "./task-automation";

const prefixes = { tasks: "limiqo-task-", finance: "limiqo-finance-" };
const sources = new Map<keyof typeof prefixes, TaskReminder[]>();
const channel = "limiqo-task-reminders";
let queue = Promise.resolve();
export const supportsDeviceReminders = true;

async function prepareChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(channel, {
      name: "Limiqo reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

export async function enableDeviceReminders(): Promise<boolean> {
  await prepareChannel();
  const settings = await Notifications.requestPermissionsAsync();
  return settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

function syncReminders(source: keyof typeof prefixes, reminders: TaskReminder[]): Promise<void> {
  sources.set(source, reminders);
  const operation = queue.then(async () => {
    const settings = await Notifications.getPermissionsAsync();
    const granted = settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    const known = [...sources.keys()].map((key) => prefixes[key]);
    const current = pending.filter((item) => known.some((prefix) => item.identifier.startsWith(prefix)));
    const now = Date.now();
    const availableSlots = Math.max(0, 60 - (pending.length - current.length));
    const desired = granted ? [...sources.entries()]
      .flatMap(([key, items]) => items.filter((item) => item.at > now).map((item) => ({ ...item, id: prefixes[key] + item.id })))
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)).slice(0, availableSlots) : [];
    const wanted = new Map(desired.map((item) => [item.id, item]));
    const fingerprints = new Map(current.map(({ identifier, content }) => [identifier, content.data?.fingerprint]));
    for (const item of current) {
      if (!wanted.has(item.identifier)) await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    if (!desired.length) return;
    await prepareChannel();
    for (const [identifier, item] of wanted) {
      const fingerprint = JSON.stringify([item.at, item.title, item.label]);
      if (fingerprints.get(identifier) === fingerprint || item.at <= Date.now()) continue;
      if (fingerprints.has(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title: item.title, body: item.label, data: { fingerprint } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.at, channelId: channel },
      });
    }
  });
  queue = operation.catch(() => undefined);
  return operation;
}

export function syncDeviceReminders(tasks: Task[]): Promise<void> {
  return syncReminders("tasks", taskReminders(tasks));
}

export function syncFinanceDeviceReminders(reminders: TaskReminder[]): Promise<void> {
  return syncReminders("finance", reminders);
}
