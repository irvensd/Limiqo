const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createSeed } = require("../.test-build/data.js");
const { plannerReducer } = require("../.test-build/planner.js");
const { buildReviewRecommendations } = require("../.test-build/review-recommendations.js");
const { emptyPlanning } = require("../.test-build/task-automation.js");

const now = new Date(2026, 11, 5, 15);
const task = (id, data = {}) => ({ id, title: id, area: "Life", done: false, today: false, order: 1, projectId: null, goalId: null, ...data });
const repeat = (nextId = null) => ({ ...emptyPlanning, repeat: "daily", nextId, scheduleDay: 1, deadlineDay: null });
const completed = (date) => ({ done: true, completedAt: date.toISOString() });

test("recommendations count missed records in the same routine and update after rescheduling", () => {
  const state = createSeed("", now);
  assert.deepEqual(buildReviewRecommendations(state, now), []);
  const first = task("one", { ...completed(new Date(2026, 11, 1, 12)), title: "Read", scheduledFor: "2026-11-30T09:00", automation: repeat("two") });
  const second = task("two", { ...completed(new Date(2026, 11, 3, 12)), title: "Read", scheduledFor: "2026-12-02T09:00", automation: repeat("three") });
  const third = task("three", { title: "Morning reading", scheduledFor: "2026-12-04T09:00", automation: repeat() });
  const unrelated = task("four", { title: "Morning reading", scheduledFor: "2026-11-29T09:00", automation: repeat() });

  state.tasks = [unrelated, second, third, first];
  const one = buildReviewRecommendations(state, now);
  assert.equal(one[0].id, "repeat/one");
  assert.equal(one[0].title, "Morning reading");
  assert.match(one[0].reason, /^3 occurrences .*last 7 days/);
  assert.equal(one[0].action.task.id, "three");
  assert.equal(one[0].action.kind, "schedule");
  assert.equal(one.filter((item) => item.id.startsWith("repeat/")).length, 1);

  const changed = plannerReducer(state, { type: "schedule-task", id: "three", scheduledFor: "2026-12-05T18:00" }, now);
  assert.equal(buildReviewRecommendations(changed, now).some((item) => item.id === "repeat/one"), false);
  const untracked = { ...state, tasks: [unrelated] };
  assert.equal(buildReviewRecommendations(untracked, now).some((item) => item.id.startsWith("repeat/")), false);
});

test("overdue, carried, and goal recommendations explain their evidence and omit inapplicable records", () => {
  const state = createSeed("", now);
  state.goals = [
    { id: "stalled", title: "Restore the garden", status: "active", area: "Life" },
    { id: "no-next", title: "Read more", status: "active", area: "Life" },
    { id: "already-booked", title: "Write regularly", status: "active", area: "Life" },
    { id: "new", title: "New goal", status: "active", area: "Life" },
    { id: "closed", title: "Closed", status: "reached", area: "Life" },
  ];
  state.tasks = [
    task("slipped", { title: "Sort files", dueDate: "2026-12-01" }),
    task("overdue", { title: "Send forms", dueDate: "2026-11-28" }),
    task("due-today", { dueDate: "2026-12-05" }),
    task("old", { ...completed(new Date(2026, 10, 17, 12)), goalId: "stalled" }),
    task("step", { goalId: "stalled" }),
    task("booked-old", { ...completed(new Date(2026, 10, 2, 12)), goalId: "already-booked" }),
    task("booked-new", { goalId: "already-booked", scheduledFor: "2026-12-06T09:00" }),
    task("new-step", { goalId: "new" }),
  ];
  state.reviewHistory.rollovers = ["2026-12-01", "2026-12-02", "2026-11-25"].map((day) => ({
    day, tasks: [{ taskId: "slipped", title: "Sort files", area: "Life" }],
  }));

  const result = buildReviewRecommendations(state, now);
  assert.deepEqual(result.map(({ id }) => id), ["rollover/slipped", "overdue/overdue", "goal/no-next", "goal/stalled"]);
  assert.match(result[0].reason, /unfinished on 2 days/);
  assert.match(result[1].reason, /due on Nov 28, 2026/);
  assert.match(result[2].reason, /no unfinished steps/);
  assert.match(result[3].reason, /last 14 days.*Nov 17, 2026/);
  assert.deepEqual(result[3].action, { kind: "goals", area: "Life" });
});
