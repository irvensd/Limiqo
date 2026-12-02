const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createSeed } = require("../.test-build/data.js");
const { buildReviewAnalytics } = require("../.test-build/review-analytics.js");
const { emptyPlanning } = require("../.test-build/task-automation.js");

const now = new Date(2026, 11, 3, 15);
const completed = (day) => ({ done: true, completedAt: new Date(2026, 11, day, 12).toISOString() });
const task = (id, values) => ({ id, title: id, area: "Life", done: false, ...values });
const repeat = { ...emptyPlanning, repeat: "weekly", nextId: null };

test("Review computes calendar-day completion trends, commitments, repeats, time sources, and goals", () => {
  const state = createSeed("", now);
  state.goals = [{ id: "goal", title: "Launch", status: "active", progress: 50 }];
  state.tasks = [
    task("launch", { ...completed(3), area: "Product", goalId: "goal", estimateMinutes: 90, timeSpentMinutes: 50 }),
    task("open-goal-step", { goalId: "goal", dueDate: "2026-12-03" }),
    task("late", { ...completed(2), scheduledFor: "2026-11-30T09:00", dueDate: "2026-12-01", estimateMinutes: 20 }),
    task("open", { dueDate: "2026-12-02", automation: repeat }),
    task("kept", { ...completed(1), dueDate: "2026-12-01", automation: repeat }),
    task("late-repeat", { ...completed(2), dueDate: "2026-12-01", automation: repeat }),
    task("today-repeat", { dueDate: "2026-12-03", automation: repeat }),
    task("old", { ...completed(-4), dueDate: "2026-11-20" }),
    task("imported", { done: true, dueDate: "2026-12-01" }),
  ];
  state.career.studyPlans = [{ sessions: [{ date: "2026-12-03", minutes: 30 }, { date: "2026-12-04", minutes: 100 }] }];
  state.fitness.routines = [{ id: "lift", name: "Lift" }];
  state.fitness.workouts = [{ routineId: "lift", date: "2026-12-02" }, { routineId: "lift", date: "2026-11-22" }];

  const week = buildReviewAnalytics(state, now, 7);
  assert.equal(week.start, "2026-11-27");
  assert.deepEqual(week.trend.map(({ count }) => count), [0, 0, 0, 0, 1, 2, 1]);
  assert.deepEqual(week.missed.map(({ task, day, kind }) => [task.id, day, kind]), [
    ["open", "2026-12-02", "Due"], ["late-repeat", "2026-12-01", "Due"], ["late", "2026-11-30", "Scheduled"],
  ]);
  assert.deepEqual(week.repeats, { onTime: 1, late: 1, open: 1 });
  assert.deepEqual(week.areaTime, [
    { area: "Learning", taskMinutes: 0, studyMinutes: 30, estimatedMinutes: 0 },
    { area: "Life", taskMinutes: 0, studyMinutes: 0, estimatedMinutes: 20 },
    { area: "Product", taskMinutes: 50, studyMinutes: 0, estimatedMinutes: 0 },
  ]);
  assert.equal(week.workouts[0].count, 1);
  assert.deepEqual(week.goals[0], { goal: state.goals[0], total: 2, done: 1, recent: 1 });

  const month = buildReviewAnalytics(state, now, 30);
  assert.equal(month.start, "2026-11-04");
  assert.equal(month.trend.length, 5);
  assert.equal(month.completed.length, 5);
  assert.equal(month.trend.reduce((total, range) => total + range.count, 0), 5);
  assert.equal(month.workouts[0].count, 2);
  assert.ok(month.missed.some(({ task }) => task.id === "old"));
});
