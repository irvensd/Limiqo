import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { Task } from "./data";
import { reviewReminderPrefix, reviewReminderSchedules, type ReviewReminderSettings } from "./review-reminders";
import { taskReminders, type TaskReminder } from "./task-automation";

const prefixes = { tasks: "limiqo-task-", finance: "limiqo-finance-" };
const sources = new Map<keyof typeof prefixes, TaskReminder[]>();
let reviewSettings: ReviewReminderSettings | undefined;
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

function syncReminders(): Promise<void> {
  const operation = queue.then(async () => {
    const settings = await Notifications.getPermissionsAsync();
    const granted = settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    const known = [...sources.keys()].map((key) => prefixes[key]);
    if (reviewSettings) known.push(reviewReminderPrefix);
    const current = pending.filter((item) => known.some((prefix) => item.identifier.startsWith(prefix)));
    const now = Date.now();
    const availableSlots = Math.max(0, 60 - (pending.length - current.length));
    const recurring = granted && reviewSettings ? reviewReminderSchedules(reviewSettings).map((schedule) => {
      const { kind, title, label, hour, minute } = schedule;
      const time = { hour, minute, channelId: channel };
      const trigger: Notifications.SchedulableNotificationTriggerInput = kind === "daily"
        ? { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...time }
        : { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: schedule.weekday, ...time };
      return { id: reviewReminderPrefix + kind, title, label, trigger, fingerprint: JSON.stringify([trigger, title, label]) };
    }) : [];
    const dated = granted ? [...sources.entries()]
      .flatMap(([key, items]) => items.filter((item) => item.at > now).map((item) => ({ ...item, id: prefixes[key] + item.id })))
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
      .slice(0, Math.max(0, availableSlots - recurring.length))
      .map((item) => ({
        ...item,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.at, channelId: channel } as const,
        fingerprint: JSON.stringify([item.at, item.title, item.label]),
      })) : [];
    const desired = [...recurring, ...dated].slice(0, availableSlots);
    const wanted = new Map(desired.map((item) => [item.id, item]));
    const fingerprints = new Map(current.map(({ identifier, content }) => [identifier, content.data?.fingerprint]));
    for (const item of current) {
      if (!wanted.has(item.identifier)) await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    if (!desired.length) return;
    await prepareChannel();
    for (const [identifier, item] of wanted) {
      if (fingerprints.get(identifier) === item.fingerprint ||
        (item.trigger.type === Notifications.SchedulableTriggerInputTypes.DATE && Number(item.trigger.date) <= Date.now())) continue;
      if (fingerprints.has(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title: item.title, body: item.label, data: { fingerprint: item.fingerprint } },
        trigger: item.trigger,
      });
    }
  });
  queue = operation.catch(() => undefined);
  return operation;
}

export function syncDeviceReminders(tasks: Task[], reviews?: ReviewReminderSettings): Promise<void> {
  sources.set("tasks", taskReminders(tasks));
  if (reviews) reviewSettings = reviews;
  return syncReminders();
}

export function syncFinanceDeviceReminders(reminders: TaskReminder[]): Promise<void> {
  sources.set("finance", reminders);
  return syncReminders();
}

export function syncReviewDeviceReminders(settings: ReviewReminderSettings): Promise<void> {
  reviewSettings = settings;
  return syncReminders();
}
