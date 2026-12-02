const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { wrap } = require("node:module");
const { runInThisContext } = require("node:vm");
const ts = require("typescript");
const {
  defaultReviewReminders, nextReviewNotices, readReviewReminders, reviewReminderSchedules,
} = require("../.test-build/review-reminders.js");
const { localDateKey } = require("../.test-build/helpers.js");
const { emptyPlanning } = require("../.test-build/task-automation.js");

test("daily and weekly review prompts use the configured local clock and recur through midnight", () => {
  assert.deepEqual(reviewReminderSchedules(defaultReviewReminders()), []);
  const settings = {
    daily: { enabled: true, time: "00:00" },
    weekly: { enabled: true, time: "16:30", weekday: 1 },
  };
  assert.throws(() => readReviewReminders({ ...settings, daily: { enabled: true, time: "24:00" } }), /time/);
  assert.throws(() => readReviewReminders({ ...settings, weekly: { ...settings.weekly, weekday: 0 } }), /day/);
  assert.deepEqual(readReviewReminders(settings), settings);
  const saturday = +new Date(2026, 11, 5, 23, 59);
  const sunday = nextReviewNotices(settings, saturday);
  assert.deepEqual(sunday.map(({ at }) => at), [+new Date(2026, 11, 6), +new Date(2026, 11, 6, 16, 30)]);
  assert.equal(nextReviewNotices(settings, sunday[0].at)[0].at, +new Date(2026, 11, 7));
  assert.equal(nextReviewNotices(settings, sunday[1].at)[1].at, +new Date(2026, 11, 13, 16, 30));
});

test("phone reviews use repeat triggers and reschedule or cancel independently of dated reminders", async () => {
  const pending = new Map([["external", { identifier: "external", content: {} }]]);
  const scheduled = [];
  const cancelled = [];
  let granted = true;
  const notifications = {
    AndroidImportance: { DEFAULT: "default" },
    IosAuthorizationStatus: { PROVISIONAL: 3 },
    SchedulableTriggerInputTypes: { DAILY: "daily", WEEKLY: "weekly", DATE: "date" },
    setNotificationHandler() {},
    async setNotificationChannelAsync() {},
    async getPermissionsAsync() { return { granted }; },
    async getAllScheduledNotificationsAsync() { return [...pending.values()]; },
    async scheduleNotificationAsync(request) { scheduled.push(request.identifier); pending.set(request.identifier, request); },
    async cancelScheduledNotificationAsync(identifier) { cancelled.push(identifier); pending.delete(identifier); },
  };
  const filename = join(__dirname, "../lib/device-reminders.ts");
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const device = { exports: {} };
  runInThisContext(wrap(outputText), { filename })(device.exports, (name) => {
    if (name === "react-native") return { Platform: { OS: "android" } };
    if (name === "expo-notifications") return notifications;
    return require("../.test-build/" + name + ".js");
  }, device, filename, __dirname);

  const { syncDeviceReminders, syncReviewDeviceReminders, syncFinanceDeviceReminders } = device.exports;
  const review = { daily: { enabled: true, time: "19:15" }, weekly: { enabled: true, time: "17:30", weekday: 6 } };
  const tomorrow = localDateKey(new Date(Date.now() + 86_400_000));
  await syncDeviceReminders([{ id: "task", title: "Task", scheduledFor: tomorrow + "T12:00",
    automation: { ...emptyPlanning, scheduleReminder: 0 } }], review);
  await syncFinanceDeviceReminders([{ id: "bill", title: "Finance", label: "Bill reminder", at: Date.now() + 3600000 }]);
  assert.equal(pending.get("limiqo-review-daily").trigger.type, "daily");
  assert.equal(pending.get("limiqo-review-daily").trigger.hour, 19);
  assert.equal(pending.get("limiqo-review-daily").trigger.minute, 15);
  assert.equal(pending.get("limiqo-review-weekly").trigger.type, "weekly");
  assert.equal(pending.get("limiqo-review-weekly").trigger.weekday, 6);
  assert.equal(pending.get("limiqo-task-task-schedule").trigger.type, "date");
  assert.equal(pending.get("limiqo-finance-bill").trigger.type, "date");

  const unchanged = scheduled.length;
  await syncReviewDeviceReminders(review);
  assert.equal(scheduled.length, unchanged);
  await syncReviewDeviceReminders({
    daily: { ...review.daily, enabled: false }, weekly: { ...review.weekly, time: "16:00" },
  });
  assert.deepEqual(cancelled, ["limiqo-review-daily", "limiqo-review-weekly"]);
  assert.equal(pending.get("limiqo-review-weekly").trigger.hour, 16);
  assert.equal(scheduled.length, unchanged + 1);
  assert.ok(pending.has("limiqo-task-task-schedule") && pending.has("limiqo-finance-bill") && pending.has("external"));

  granted = false;
  await syncReviewDeviceReminders(review);
  assert.deepEqual([...pending.keys()], ["external"]);
});
