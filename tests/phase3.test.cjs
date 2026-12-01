const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createSeed } = require("../.test-build/data.js");
const { buildDailyPlan } = require("../.test-build/daily-planning.js");
const { plannerReducer } = require("../.test-build/planner.js");
const { formatScheduleBlock, scheduleConflicts } = require("../.test-build/schedule.js");
const { emptyPlanning, taskReminders } = require("../.test-build/task-automation.js");

function task(id, fields = {}) {
  return { id, title: id, area: "Life", projectId: null, goalId: null, today: false, done: false, order: 1, ...fields };
}

function makeRepeat(frequency, scheduledFor, dueDate, now) {
  const state = { ...createSeed("Tester", now), tasks: [task("series", { dueDate, estimateMinutes: 30 })] };
  return plannerReducer(state, {
    type: "schedule-task", id: "series", scheduledFor,
    planning: { ...emptyPlanning, repeat: frequency, scheduleReminder: 10, deadlineReminder: 0 },
  }, now);
}

test("daily repeats skip missed days, carry reminders, and generate only one successor after undo", () => {
  const now = new Date(2026, 11, 3, 16);
  const original = makeRepeat("daily", "2026-11-30T14:00", "2026-12-01", now);
  const complete = { type: "toggle-task", id: "series" };
  const completed = plannerReducer(original, complete, now, () => "next");
  const next = completed.tasks[0];
  assert.equal(next.scheduledFor, "2026-12-04T14:00");
  assert.equal(next.dueDate, "2026-12-05");
  assert.equal(next.estimateMinutes, 30);
  assert.equal(next.today, false);
  assert.equal(next.automation.scheduleReminder, 10);
  assert.equal(completed.tasks[1].completedAt, now.toISOString());
  const reopened = plannerReducer(completed, complete, now, () => "unused");
  const recompleted = plannerReducer(reopened, complete, now, () => "duplicate");
  assert.deepEqual(recompleted.tasks.map(({ id }) => id), ["next", "series"]);
});

test("weekly repeats keep their wall-clock time and monthly repeats keep the original month day", () => {
  const march = new Date(2026, 2, 1, 15);
  const weekly = makeRepeat("weekly", "2026-03-01T14:00", null, march);
  assert.equal(plannerReducer(weekly, { type: "toggle-task", id: "series" }, march, () => "spring").tasks[0].scheduledFor,
    "2026-03-08T14:00");

  const january = new Date(2026, 0, 31, 18);
  const monthly = makeRepeat("monthly", "2026-01-31T14:00", "2026-01-31", january);
  const february = plannerReducer(monthly, { type: "toggle-task", id: "series" }, january, () => "feb");
  assert.equal(february.tasks[0].scheduledFor, "2026-02-28T14:00");
  const edit = plannerReducer(february, {
    type: "edit-task", id: "feb", title: "Rename", timing: { dueDate: "2026-02-28", estimateMinutes: 45 },
  }, new Date(2026, 1, 28, 15));
  const next = plannerReducer(edit, { type: "toggle-task", id: "feb" }, new Date(2026, 1, 28, 15), () => "mar").tasks[0];
  assert.equal(next.scheduledFor, "2026-03-31T14:00");
  assert.equal(next.dueDate, "2026-03-31");
});

test("reminders follow rescheduling and disappear when their trigger is removed or completed", () => {
  const now = new Date(2026, 11, 3, 12);
  const state = makeRepeat("weekly", "2026-12-03T14:00", "2026-12-04", now);
  assert.deepEqual(taskReminders(state.tasks).map(({ at }) => at), [
    new Date(2026, 11, 3, 13, 50).getTime(), new Date(2026, 11, 4, 9).getTime(),
  ]);
  const moved = plannerReducer(state, { type: "schedule-task", id: "series", scheduledFor: "2026-12-03T16:00" }, now);
  assert.equal(taskReminders(moved.tasks)[0].at, new Date(2026, 11, 3, 15, 50).getTime());
  const unscheduled = plannerReducer(moved, { type: "schedule-task", id: "series", scheduledFor: null }, now);
  assert.deepEqual(taskReminders(unscheduled.tasks).map(({ label }) => label), ["Task deadline reminder"]);
  assert.equal(taskReminders([{ ...unscheduled.tasks[0], done: true }]).length, 0);
});

test("capacity counts overlapping blocks once, includes work completed today, and suggests only the work that fits", () => {
  const now = new Date(2026, 11, 3, 13);
  const state = {
    ...createSeed("Tester", now),
    tasks: [
      task("block-a", { scheduledFor: "2026-12-03T14:00", estimateMinutes: 30, today: true }),
      task("block-b", { scheduledFor: "2026-12-03T14:15", estimateMinutes: 30 }),
      task("spent", { done: true, estimateMinutes: 10, completedAt: now.toISOString() }),
      task("too-long", { dueDate: "2026-12-02", estimateMinutes: 70 }),
      task("urgent", { dueDate: "2026-12-03", estimateMinutes: 30 }),
      task("short", { estimateMinutes: 10 }),
      task("unknown", { dueDate: "2026-12-03" }),
      task("tomorrow", { scheduledFor: "2026-12-04T10:00", estimateMinutes: 1 }),
    ],
  };
  const configured = plannerReducer(state, { type: "set-daily-capacity", minutes: 100 }, now);
  const plan = buildDailyPlan(configured, now);
  assert.equal(plan.scheduled, 45);
  assert.equal(plan.priorities, 10);
  assert.equal(plan.remaining, 45);
  assert.deepEqual(plan.suggestions.map(({ task, reason }) => [task.id, reason]),
    [["urgent", "Due today"], ["short", "Fits the time left"]]);
  assert.equal(plan.unestimated, 1);
  assert.equal(buildDailyPlan(configured, new Date(2026, 11, 4, 10)).capacity, null);

  assert.equal(formatScheduleBlock("2026-12-03T14:00", 30), "2:00 PM–2:30 PM");
  assert.equal(formatScheduleBlock("2026-12-03T23:45", 30), "11:45 PM–12:15 AM (+1 day)");
  assert.deepEqual(scheduleConflicts(state.tasks, task("new", { estimateMinutes: 15 }), "2026-12-03T14:00").map(({ id }) => id), ["block-a"]);
  assert.equal(scheduleConflicts(state.tasks, task("new", { estimateMinutes: 15 }), "2026-12-03T14:45").length, 0);
});
