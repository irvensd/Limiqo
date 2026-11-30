const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createSeed } = require("../.test-build/data.js");
const { openTodayCount } = require("../.test-build/helpers.js");
const { advanceDay, plannerReducer } = require("../.test-build/planner.js");
const { encodeBackup, forToday, mergeImport, readBackup, readLegacySnapshot } = require("../.test-build/persistence/backup.js");

const now = new Date(2026, 10, 29, 12);
const tomorrow = new Date(2026, 10, 30, 12);

function task(id, order, changes = {}) {
  return { id, title: id, order, area: "Life", projectId: null, goalId: null, today: false, done: false, ...changes };
}

test("Today guards swap and reopening when all three unfinished slots are occupied", () => {
  const state = {
    ...createSeed("Tester", now),
    tasks: [
      task("one", 1, { today: true }),
      task("two", 2, { today: true }),
      task("three", 3, { today: true }),
      task("done", 4, { today: true, done: true, completedAt: now.toISOString() }),
      task("waiting", 5),
    ],
  };
  assert.equal(plannerReducer(state, { type: "swap-today-task", outId: "one", inId: "missing" }, now), state);
  assert.equal(plannerReducer(state, { type: "swap-today-task", outId: "done", inId: "waiting" }, now), state);

  const swapped = plannerReducer(state, { type: "swap-today-task", outId: "one", inId: "waiting" }, now);
  assert.equal(openTodayCount(swapped.tasks), 3);
  assert.equal(swapped.tasks.find(({ id }) => id === "one").today, false);
  assert.equal(swapped.tasks.find(({ id }) => id === "waiting").today, true);

  const reopened = plannerReducer(swapped, { type: "toggle-task", id: "done" }, now);
  assert.equal(openTodayCount(reopened.tasks), 3);
  assert.deepEqual(reopened.tasks.find(({ id }) => id === "done"), task("done", 4, { completedAt: null }));
});

test("linked progress follows steps, rollover preserves completion, and project deletion keeps goal-owned work", () => {
  let state = createSeed("Tester", now);
  let number = 0;
  const id = (prefix) => `${prefix}-${++number}`;
  const dispatch = (action) => { state = plannerReducer(state, action, now, id); };
  dispatch({ type: "create-project", name: "Project", description: "", area: "Life" });
  dispatch({ type: "create-goal", title: "Goal", note: "", area: "Life", projectId: "p-1", nextStep: "Step" });
  dispatch({ type: "bring-task-to-today", id: "t-3" });
  dispatch({ type: "toggle-task", id: "t-3" });
  assert.equal(state.projects[0].progress, 100);
  assert.equal(state.goals[0].progress, 100);
  assert.equal(state.tasks[0].completedAt, now.toISOString());

  state = advanceDay(state, tomorrow);
  assert.equal(state.tasks[0].today, false);
  assert.equal(state.tasks[0].done, true);

  dispatch({ type: "delete-project", id: "p-1" });
  assert.equal(state.goals[0].projectId, null);
  assert.equal(state.tasks[0].projectId, null);
  assert.equal(state.tasks[0].goalId, state.goals[0].id);
});

test("legacy import retains completion and custom areas and flags damaged links", () => {
  const snapshot = {
    ...createSeed("Legacy", now),
    areas: ["Life"],
    tasks: [task("legacy", 1, { area: "Ministry", done: true, today: true, projectId: "orphan" })],
    review: { clearedInbox: true, choseTomorrow: true },
  };
  delete snapshot.user.dayKey;
  delete snapshot.user.onboarded;
  const result = forToday(readLegacySnapshot(JSON.stringify(snapshot)), now);
  assert.equal(result.state.user.onboarded, true);
  assert.equal(result.state.review.choseTomorrow, true);
  assert.deepEqual(result.state.areas, ["Life", "Ministry"]);
  assert.deepEqual(result.state.tasks[0], task("legacy", 1, { area: "Ministry", done: true, completedAt: null }));
  assert.equal(result.notes.length, 3);
});

test("legacy overflow uses task ordering and backup decoding rejects broken archives and duplicate IDs", () => {
  const state = {
    ...createSeed("Tester", now),
    tasks: [4, 1, 3, 2].map((order) => task(String(order), order, { today: true })),
  };
  const restored = forToday(readBackup(encodeBackup(state)), now);
  assert.deepEqual(restored.state.tasks.filter(({ today }) => today).map(({ id }) => id), ["1", "3", "2"]);
  assert.throws(() => readBackup("{"), /valid JSON/);
  assert.throws(() => readBackup(JSON.stringify({ format: "limiqo-planner", version: 99 })), /supported version/);
  assert.throws(() => readBackup(encodeBackup({ ...state, tasks: [task("same", 1), task("same", 2)] })), /duplicate IDs/);
});

test("merging keeps local values and includes records present only in the imported source", () => {
  const current = { ...createSeed("Local", now), tasks: [task("shared", 1, { title: "Local edit" }), task("local-only", 2)] };
  const incoming = { ...createSeed("Old account", now), tasks: [task("shared", 1), task("cloud-only", 2)] };
  const result = mergeImport(current, readLegacySnapshot(JSON.stringify(incoming)), now);

  assert.equal(result.state.user.name, "Local");
  assert.deepEqual(result.state.tasks.map(({ title }) => title), ["Local edit", "local-only", "cloud-only"]);
});

test("closing a goal parks unfinished Today work and keeps reached goals at 100 percent", () => {
  const state = {
    ...createSeed("Tester", now),
    goals: [{ id: "g", title: "Goal", area: "Life", projectId: null, progress: 0, status: "active", note: "" }],
    tasks: [task("linked", 1, { goalId: "g", today: true })],
  };
  const reached = plannerReducer(state, { type: "set-goal-status", id: "g", status: "reached" }, now);
  assert.equal(reached.goals[0].progress, 100);
  assert.equal(reached.tasks[0].today, false);
  assert.equal(plannerReducer(reached, { type: "set-goal-status", id: "g", status: "released" }, now), reached);
});

test("idea promotion retains a valid area when the old default area was deleted", () => {
  let state = { ...createSeed("Tester", now), areas: ["Life"] };
  state = plannerReducer(state, { type: "create-idea", area: "Life", title: "Idea", description: "" }, now, () => "idea");
  assert.equal(state.ideas[0].capturedAt, now.toISOString());
  state = plannerReducer(state, { type: "promote-idea", id: "idea" }, now, () => "project");
  assert.equal(state.ideas[0].status, "archived");
  assert.equal(state.projects[0].area, "Life");
});

test("quick capture keeps standalone tasks in Up next with a valid area", () => {
  const state = { ...createSeed("Tester", now), areas: ["Product"] };
  assert.equal(plannerReducer(state, { type: "capture-task", title: "  " }, now), state);
  const captured = plannerReducer(state, { type: "capture-task", title: "  Call back  " }, now, () => "quick");
  assert.deepEqual(captured.tasks, [task("quick", 1, { title: "Call back", area: "Product" })]);
  const nextCapture = { type: "capture-task", id: "new-capture", title: "Call back" };
  const both = plannerReducer(captured, nextCapture, now);
  assert.equal(plannerReducer(both, nextCapture, now), both);
  const planned = plannerReducer(both, { type: "bring-task-to-today", id: "new-capture" }, now);
  assert.equal(openTodayCount(planned.tasks), 1);
  assert.equal(planned.tasks.find(({ today }) => today).id, "new-capture");
});
