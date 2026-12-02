const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { createSeed } = require("../.test-build/data.js");
const { plannerReducer } = require("../.test-build/planner.js");
const { encodeBackup, readBackup } = require("../.test-build/persistence/backup.js");
const { PlannerConflict } = require("../.test-build/persistence/repository.js");
const { openSqliteRepository } = require("../.test-build/persistence/sqlite.js");

const now = new Date(2026, 10, 29, 14);

function connection(database, before = () => {}) {
  return {
    async execAsync(sql) { before(sql); database.exec(sql); },
    async getFirstAsync(sql, ...params) { return database.prepare(sql).get(...params) ?? null; },
    async getAllAsync(sql, ...params) { return database.prepare(sql).all(...params); },
    async runAsync(sql, ...params) { before(sql); return database.prepare(sql).run(...params); },
    async withTransactionAsync(callback) {
      database.exec("BEGIN");
      try {
        await callback();
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function document(state) {
  return { revision: 1, state, importedSources: [], recovery: null };
}

function linkedState() {
  let state = createSeed("Tester", now);
  let number = 0;
  const createId = (prefix) => `${prefix}-${++number}`;
  for (const action of [
    { type: "complete-onboarding", name: "Tester" },
    { type: "add-area", name: "Custom area" },
    { type: "create-project", name: "Project", description: "", area: "Custom area" },
    { type: "create-goal", title: "Goal", note: "", area: "Custom area", projectId: "p-1", nextStep: "First step" },
    { type: "create-project-task", title: "Another step", projectId: "p-1" },
    { type: "bring-task-to-today", id: "t-3" },
    { type: "toggle-task", id: "t-3" },
    { type: "set-review", key: "choseTomorrow" },
  ]) {
    state = plannerReducer(state, action, now, createId);
  }
  return state;
}

test("migration rolls back an interruption and can run again", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    await assert.rejects(openSqliteRepository(connection(database, (sql) => {
      if (sql === "PRAGMA user_version = 1") throw new Error("interrupted");
    })), /interrupted/);
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 0);
    assert.equal(database.prepare("SELECT name FROM sqlite_schema WHERE name = 'profile'").get(), undefined);

    const repo = await openSqliteRepository(connection(database));
    assert.equal(await repo.load(), null);
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 15);
    assert.equal(database.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  } finally {
    database.close();
  }
});

test("SQLite reopens with linked records, selection, review and recovery intact", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "limiqo-sqlite-"));
  const file = join(folder, "planner.db");
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const dueDate = "2026-12-04";
  const timed = plannerReducer(linkedState(), {
    type: "edit-today-task", id: "t-3", title: "First step", timing: { dueDate, estimateMinutes: 30 },
  }, now);
  const scheduledFor = "2026-12-03T14:00";
  const scheduled = plannerReducer(timed, { type: "schedule-task", id: "t-3", scheduledFor,
    planning: { repeat: "weekly", scheduleReminder: 10, deadlineReminder: 1440 },
  }, now);
  const state = plannerReducer(scheduled, { type: "set-daily-capacity", minutes: 120 }, now);
  const backup = encodeBackup(createSeed("Earlier", now));
  const saved = { ...document(state), importedSources: ["limiqo.v2.owner"], recovery: backup };
  const first = new DatabaseSync(file);
  try {
    const repo = await openSqliteRepository(connection(first));
    await repo.save(null, saved);
  } finally {
    first.close();
  }

  const second = new DatabaseSync(file);
  try {
    const repo = await openSqliteRepository(connection(second));
    const result = await repo.load();
    const restored = readBackup(encodeBackup(state)).state;
    assert.deepEqual(result.state, restored);
    for (const planner of [result.state, restored]) {
      const task = planner.tasks.find(({ id }) => id === "t-3");
      assert.equal(task.dueDate, dueDate);
      assert.equal(task.estimateMinutes, 30);
      assert.equal(task.scheduledFor, scheduledFor);
      assert.equal(task.automation.repeat, "weekly");
      assert.equal(task.automation.scheduleReminder, 10);
      assert.equal(task.automation.deadlineReminder, 1440);
      assert.equal(planner.user.capacity.minutes, 120);
    }
    assert.deepEqual(result.importedSources, saved.importedSources);
    assert.equal(result.recovery, backup);

    const detached = plannerReducer(result.state, { type: "delete-project", id: "p-1" }, now);
    const moved = plannerReducer(detached, { type: "delete-area", name: "Custom area" }, now);
    await repo.save(result, { ...result, state: moved, revision: 2 });
    const after = await repo.load();
    assert.equal(after.state.projects.length, 0);
    assert.equal(after.state.tasks.length, 1);
    assert.equal(after.state.tasks[0].goalId, "g-2");
    assert.equal(after.state.tasks[0].area, "Career");
    assert.equal(after.state.tasks[0].today, true);
    const cleared = plannerReducer(after.state, {
      type: "edit-task", id: "t-3", title: "First step", timing: { dueDate: null, estimateMinutes: null },
    }, now);
    const unscheduled = plannerReducer(cleared, { type: "schedule-task", id: "t-3", scheduledFor: null }, now);
    await repo.save(after, { ...after, state: unscheduled, revision: 3 });
    const clearedTask = (await repo.load()).state.tasks[0];
    assert.equal(clearedTask.dueDate, null);
    assert.equal(clearedTask.estimateMinutes, null);
    assert.equal(clearedTask.scheduledFor, null);
    assert.equal(clearedTask.automation, undefined);
  } finally {
    second.close();
  }
});

test("failed constraint and stale writes cannot replace committed data or consume import receipts", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    const repo = await openSqliteRepository(connection(database));
    await repo.save(null, document(linkedState()));
    const current = await repo.load();

    const invalid = {
      ...current,
      revision: 2,
      importedSources: ["interrupted-import"],
      state: { ...current.state, projects: [] },
    };
    await assert.rejects(repo.save(current, invalid), /FOREIGN KEY/);
    assert.deepEqual(await repo.load(), current);

    const changed = { ...current, revision: 2, state: plannerReducer(current.state, { type: "set-name", name: "Saved" }, now) };
    await repo.save(current, changed);
    await assert.rejects(repo.save(current, invalid), PlannerConflict);
    assert.equal((await repo.load()).state.user.name, "Saved");
  } finally {
    database.close();
  }
});

test("upgrading an existing database keeps its areas and defaults them to visible", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    await assert.rejects(openSqliteRepository(connection(database, (sql) => {
      if (sql.startsWith("ALTER TABLE areas")) throw new Error("waiting to upgrade");
    })), /waiting to upgrade/);
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 1);
    database.prepare("INSERT INTO areas VALUES (?, ?, ?)").run("Original", "original", 0);
    await openSqliteRepository(connection(database));
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 15);
    assert.equal(database.prepare("SELECT hidden_in_life FROM areas WHERE name = ?").get("Original").hidden_in_life, 0);
  } finally {
    database.close();
  }
});

test("upgrading a version 2 database preserves tasks and allows a retry after interruption", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    const interrupt = connection(database, (sql) => {
      if (sql === "PRAGMA user_version = 3") throw new Error("interrupted timing migration");
    });
    await assert.rejects(openSqliteRepository(interrupt), /interrupted timing migration/);
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 2);
    database.prepare("INSERT INTO areas (name, normalized_name, list_position) VALUES (?, ?, ?)")
      .run("Life", "life", 0);
    database.prepare("INSERT INTO tasks (id, title, area, done, sort_order, list_position) VALUES (?, ?, ?, ?, ?, ?)")
      .run("old-task", "Existing task", "Life", 0, 1, 0);
    await openSqliteRepository(connection(database));
    const task = database.prepare("SELECT title, due_date, estimate_minutes FROM tasks WHERE id = ?").get("old-task");
    assert.equal(task.title, "Existing task");
    assert.equal(task.due_date, null);
    assert.equal(task.estimate_minutes, null);
  } finally {
    database.close();
  }
});

test("the calendar migration preserves due dates and estimates on existing tasks", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    await assert.rejects(openSqliteRepository(connection(database, (sql) => {
      if (sql === "PRAGMA user_version = 4") throw new Error("interrupted calendar migration");
    })), /interrupted calendar migration/);
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 3);
    database.prepare("INSERT INTO areas (name, normalized_name, list_position) VALUES (?, ?, ?)").run("Life", "life", 0);
    database.prepare(`INSERT INTO tasks (id, title, area, done, sort_order, list_position, due_date, estimate_minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run("old-task", "Existing task", "Life", 0, 1, 0, "2026-12-04", 30);
    await openSqliteRepository(connection(database));
    const task = database.prepare("SELECT due_date, estimate_minutes, scheduled_for FROM tasks WHERE id = ?").get("old-task");
    assert.equal(task.due_date, "2026-12-04");
    assert.equal(task.estimate_minutes, 30);
    assert.equal(task.scheduled_for, null);
  } finally {
    database.close();
  }
});

test("workspace rename and visibility commit with existing relationships and survive backup", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    const repo = await openSqliteRepository(connection(database));
    await repo.save(null, document(linkedState()));
    const current = await repo.load();
    const renamed = plannerReducer(current.state, {
      type: "update-area", area: "Custom area", name: "Study", hidden: true,
    }, now);
    await repo.save(current, { ...current, revision: 2, state: renamed });
    const { state } = await repo.load();
    assert.deepEqual(state.hiddenAreas, ["Study"]);
    assert.equal(state.tasks[1].goalId, "g-2");
    assert.equal(state.tasks[1].area, "Study");
    assert.equal(state.goals[0].projectId, "p-1");
    assert.equal(state.goals[0].area, "Study");
    assert.equal(state.projects[0].area, "Study");
    assert.deepEqual(readBackup(encodeBackup(state)).state.hiddenAreas, ["Study"]);
  } finally {
    database.close();
  }
});

test("Career survives a planner upgrade, SQLite reopen and planner backup", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN career; ALTER TABLE profile DROP COLUMN portfolio; ALTER TABLE profile DROP COLUMN milestones; ALTER TABLE profile DROP COLUMN fitness; ALTER TABLE profile DROP COLUMN nutrition; ALTER TABLE profile DROP COLUMN faith; ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 5;");

    const repository = await openSqliteRepository(connection(database));
    const previous = await repository.load();
    assert.deepEqual(previous.state.career, { objectives: [], certifications: [], jobApplications: [], studyPlans: [] });
    assert.equal(previous.state.projects.length, 1);
    let state = plannerReducer(previous.state, {
      type: "save-career-objective",
      objective: { id: "objective", title: "Move into security", targetRole: "Security engineer", salaryCents: 13000000 },
    }, now);
    const certification = {
      id: "cert", name: "Security+", status: "scheduled", examDate: "2027-02-08", nextStudyAction: "Take a practice test",
    };
    state = plannerReducer(state, { type: "save-certification", certification }, now);
    const addStudy = { type: "plan-certification-study", id: "cert" };
    state = plannerReducer(state, addStudy, now, () => "study-task");
    assert.strictEqual(plannerReducer(state, addStudy, now), state);
    assert.equal(state.tasks[0].title, "Take a practice test");
    assert.equal(state.tasks[0].area, "Career");
    assert.equal(state.tasks[0].today, false);
    await repository.save(previous, { ...previous, revision: previous.revision + 1, state });

    const reopened = await (await openSqliteRepository(connection(database))).load();
    const restored = readBackup(encodeBackup(reopened.state)).state;
    assert.deepEqual(restored.career, state.career);
    assert.equal(restored.career.certifications[0].studyTaskId, "study-task");
    assert.ok(restored.tasks.some(({ id }) => id === "study-task"));
    const edited = plannerReducer(restored, { type: "save-certification", certification: { ...certification, status: "studying" } }, now);
    assert.equal(edited.career.certifications[0].studyTaskId, "study-task");
    const deleted = plannerReducer(edited, { type: "delete-task", id: "study-task" }, now);
    assert.equal(deleted.career.certifications[0].studyTaskId, null);
  } finally {
    database.close();
  }
});

test("job applications share Calendar tasks and reminders through SQLite and backup", async () => {
  const { readCareer, readJobApplication } = require("../.test-build/career.js");
  const { taskReminders } = require("../.test-build/task-automation.js");
  assert.deepEqual(readCareer({ objectives: [], certifications: [] }).jobApplications, []);

  const database = new DatabaseSync(":memory:");
  try {
    const application = { id: "app", company: "Nimbus", role: "Engineer", url: "https://example.com/jobs/1", stage: "applied" };
    assert.throws(() => readJobApplication({ ...application, url: "javascript:alert(1)", events: [] }, "app"), /full link/);
    let state = plannerReducer(linkedState(), { type: "save-job-application", application }, now);
    const interview = {
      type: "schedule-job-event", id: "app", event: { kind: "interview", taskId: "interview" }, scheduledFor: "2026-12-02T09:00",
      planning: { repeat: null, scheduleReminder: 10, deadlineReminder: null },
    };
    state = plannerReducer(state, interview, now);
    assert.strictEqual(plannerReducer(state, interview, now), state);
    state = plannerReducer(state, { ...interview, event: { kind: "follow-up", taskId: "follow-up" }, scheduledFor: "2026-12-04T13:00" }, now);
    state = plannerReducer(state, { type: "schedule-task", id: "interview", scheduledFor: "2026-12-02T11:00" }, now);
    state = plannerReducer(state, { type: "save-job-application", application: { ...application, company: "Nimbus Labs", stage: "interviewing" } }, now);

    const repo = await openSqliteRepository(connection(database));
    await repo.save(null, document(state));
    const { state: reopened } = await repo.load();
    const restored = readBackup(encodeBackup(reopened)).state;
    assert.deepEqual(restored.career.jobApplications, state.career.jobApplications);
    assert.equal(restored.career.jobApplications[0].events.length, 2);
    assert.equal(restored.tasks.find(({ id }) => id === "interview").scheduledFor, "2026-12-02T11:00");
    assert.deepEqual(taskReminders(restored.tasks).find(({ id }) => id === "interview-schedule"), {
      id: "interview-schedule", title: "Interview · Nimbus Labs · Engineer", label: "Scheduled task reminder",
      at: new Date("2026-12-02T10:50:00").getTime(),
    });

    const repeating = plannerReducer(restored, {
      type: "schedule-task", id: "follow-up", scheduledFor: "2026-12-04T13:00",
      planning: { repeat: "weekly", scheduleReminder: 10, deadlineReminder: null },
    }, now);
    const completed = plannerReducer(repeating, { type: "toggle-task", id: "follow-up" }, now, () => "next-follow-up");
    assert.ok(completed.career.jobApplications[0].events.some(({ taskId }) => taskId === "next-follow-up"));

    const oneEvent = plannerReducer(restored, { type: "delete-task", id: "follow-up" }, now);
    assert.deepEqual(oneEvent.career.jobApplications[0].events.map(({ taskId }) => taskId), ["interview"]);
    const removed = plannerReducer(oneEvent, { type: "delete-job-application", id: "app" }, now);
    assert.equal(removed.career.jobApplications.length, 0);
    assert.equal(taskReminders(removed.tasks).some(({ id }) => id === "interview-schedule"), false);
    assert.equal(removed.tasks.length, linkedState().tasks.length);
  } finally {
    database.close();
  }
});

test("study plans and sessions survive SQLite and backup with one linked planner task", async () => {
  const { readCareer, readStudySession } = require("../.test-build/career.js");
  const { mergeImport } = require("../.test-build/persistence/backup.js");
  assert.deepEqual(readCareer({ objectives: [], certifications: [], jobApplications: [] }).studyPlans, []);
  assert.throws(() => readStudySession({ date: "2026-02-30", minutes: 30, notes: "" }, "invalid"), /session date/);
  const database = new DatabaseSync(":memory:");
  try {
    const plan = { id: "sql", title: "SQL fundamentals", kind: "course", status: "in-progress",
      goal: "Write multi-table queries", targetMinutes: 120, nextStudyAction: "Practice joins" };
    const session = { id: "study-session", date: "2026-11-29", minutes: 30, notes: "Inner joins" };
    let state = plannerReducer(linkedState(), { type: "save-study-plan", plan }, now);
    state = plannerReducer(state, { type: "save-study-session", id: "sql", session }, now);
    state = plannerReducer(state, { type: "save-study-session", id: "sql", session: { ...session, minutes: 35 } }, now);
    const create = { type: "create-study-task", id: "sql" };
    state = plannerReducer(state, create, now, () => "study-action");
    assert.strictEqual(plannerReducer(state, create, now), state);
    const full = { ...state, tasks: [...state.tasks, ...["a", "b", "c"].map((id) => ({ ...state.tasks[0], id, today: true }))] };
    assert.strictEqual(plannerReducer(full, { type: "bring-task-to-today", id: "study-action" }, now), full);
    state = plannerReducer(state, { type: "bring-task-to-today", id: "study-action" }, now);
    assert.equal(state.tasks[0].today, true);
    assert.equal(state.tasks[0].area, "Learning");

    const repo = await openSqliteRepository(connection(database));
    await repo.save(null, document(state));
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.deepEqual(restored.career.studyPlans, state.career.studyPlans);
    assert.equal(restored.career.studyPlans[0].sessions[0].minutes, 35);
    const extra = plannerReducer(restored, { type: "save-study-session", id: "sql", session: { ...session, id: "second" } }, now);
    const merged = mergeImport(restored, { state: extra, notes: [] }, now);
    assert.equal(merged.state.career.studyPlans[0].sessions.length, 2);
    const removed = plannerReducer(restored, { type: "delete-task", id: "study-action" }, now);
    assert.equal(removed.career.studyPlans[0].studyTaskId, null);
  } finally {
    database.close();
  }
});

test("portfolio capacity, work links, and quarantine survive SQLite and backup", async () => {
  const { portfolioCapacityIssue, portfolioUsage } = require("../.test-build/portfolio.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN portfolio; ALTER TABLE profile DROP COLUMN milestones; ALTER TABLE profile DROP COLUMN fitness; ALTER TABLE profile DROP COLUMN nutrition; ALTER TABLE profile DROP COLUMN faith; ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 6;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    assert.deepEqual(previous.state.portfolio.entries, []);
    let state = plannerReducer(previous.state, { type: "set-portfolio-limits", limits: { weeklyMinutes: 360, commitments: 2 } }, now);
    const entry = { id: "product", title: "Studio tools", kind: "product", status: "active", weeklyMinutes: 240,
      maintenance: "Rotate backups", projectIds: ["p-1"], taskIds: ["t-3"] };
    state = plannerReducer(state, { type: "save-portfolio-entry", entry }, now);
    const maintenance = { ...entry, id: "venture", title: "Studio", kind: "venture", status: "maintain", weeklyMinutes: 60, taskIds: [], projectIds: [] };
    state = plannerReducer(state, { type: "save-portfolio-entry", entry: maintenance }, now);
    assert.deepEqual(portfolioUsage(state.portfolio.entries), { weeklyMinutes: 300, commitments: 2 });
    const proposed = { ...maintenance, id: "new", status: "active", weeklyMinutes: 61 };
    assert.match(portfolioCapacityIssue(state.portfolio, proposed), /weekly/);
    assert.match(portfolioCapacityIssue(state.portfolio, { ...proposed, weeklyMinutes: 1 }), /commitment/);
    assert.strictEqual(plannerReducer(state, { type: "save-portfolio-entry", entry: proposed }, now), state);
    state = plannerReducer(state, { type: "save-portfolio-entry", entry: { ...maintenance, status: "paused" } }, now);
    assert.equal(portfolioCapacityIssue(state.portfolio, proposed), null);
    state = plannerReducer(state, { type: "create-idea", title: "Future venture", description: "Consider later", area: "Business", createArea: true }, now);
    assert.equal(state.ideas[0].area, "Business");
    assert.equal(state.ideas[0].status, "quarantined");
    assert.equal(state.projects.length, previous.state.projects.length);
    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.deepEqual(restored.portfolio, state.portfolio);
    const removed = plannerReducer(restored, { type: "delete-project", id: "p-1" }, now);
    assert.deepEqual(removed.portfolio.entries[0].projectIds, []);
    const deletedEntry = plannerReducer(restored, { type: "delete-portfolio-entry", id: "product" }, now);
    assert.deepEqual(deletedEntry.tasks, restored.tasks);
    assert.equal(deletedEntry.projects.length, restored.projects.length);
  } finally {
    database.close();
  }
});

test("milestones group by target date and follow linked task completion through migration and backup", async () => {
  const { groupMilestones, milestoneProgress, readMilestone } = require("../.test-build/milestones.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN milestones; ALTER TABLE profile DROP COLUMN fitness; ALTER TABLE profile DROP COLUMN nutrition; ALTER TABLE profile DROP COLUMN faith; ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 7;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    assert.deepEqual(previous.state.milestones, []);
    let state = plannerReducer(previous.state, { type: "capture-task", id: "prepare", title: "Prepare release", area: "Product" }, now);
    const base = { id: "first", title: "Ship release", scope: { kind: "project", id: "p-1" },
      targetDate: "2026-12-02", taskIds: ["prepare", "prepare"], markedComplete: false };
    assert.throws(() => readMilestone({ ...base, targetDate: "2026-02-30" }), /target date/);
    for (const milestone of [base, { ...base, id: "late", title: "Update portfolio", targetDate: "2026-11-28",
      scope: { kind: "career" }, taskIds: [] }]) {
      state = plannerReducer(state, { type: "save-milestone", milestone: readMilestone(milestone) }, now);
    }
    const groups = (current) => groupMilestones(current.milestones, new Map(current.tasks.map((task) => [task.id, task])), "2026-11-29");
    assert.deepEqual(groups(state).overdue.map(({ id }) => id), ["late"]);
    assert.deepEqual(groups(state).upcoming.map(({ id }) => id), ["first"]);
    assert.strictEqual(plannerReducer(state, { type: "mark-milestone", id: "first", complete: true }, now), state);
    state = plannerReducer(state, { type: "toggle-task", id: "prepare" }, now);
    state = plannerReducer(state, { type: "mark-milestone", id: "late", complete: true }, now);
    assert.equal(groups(state).completed.length, 2);
    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.deepEqual(restored.milestones, state.milestones);
    const reopened = plannerReducer(restored, { type: "toggle-task", id: "prepare" }, now);
    assert.equal(groups(reopened).upcoming.length, 1);
    const noTask = plannerReducer(reopened, { type: "delete-task", id: "prepare" }, now);
    const noProject = plannerReducer(noTask, { type: "delete-project", id: "p-1" }, now);
    assert.deepEqual(noProject.milestones[0].taskIds, []);
    assert.equal(noProject.milestones[0].scope, null);
    assert.equal(milestoneProgress(noProject.milestones[0], new Map()).complete, false);
  } finally {
    database.close();
  }
});

test("fitness round-trips workouts, weights, and recurring Calendar bookings through migration", async () => {
  const { readRoutine, readWorkout, readWeighIn, workoutsThisWeek } = require("../.test-build/fitness.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN fitness; ALTER TABLE profile DROP COLUMN nutrition; ALTER TABLE profile DROP COLUMN faith; ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 8;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    assert.deepEqual(previous.state.fitness.routines, []);
    const routine = readRoutine({ id: "strength", name: "Strength", exercises: ["Squat", "Row"], weeklyGoal: 3, plannedMinutes: 45 });
    let state = plannerReducer(previous.state, { type: "save-routine", routine }, now);
    const schedule = { type: "schedule-routine", id: "strength", taskId: "scheduled-lift", scheduledFor: "2026-12-02T18:00",
      planning: { repeat: "weekly", scheduleReminder: 10, deadlineReminder: null } };
    state = plannerReducer(state, schedule, now);
    assert.strictEqual(plannerReducer(state, schedule, now), state);
    const workout = readWorkout({ id: "first-lift", routineId: "strength", routineName: "Strength", date: "2026-12-02", unit: "lb",
      sets: [{ exercise: "Squat", reps: 8, weight: 60.5 }, { exercise: "Row", reps: 10, weight: null }], taskId: "scheduled-lift" });
    assert.throws(() => readWorkout({ ...workout, sets: [{ exercise: "Squat", reps: 0, weight: 10 }] }), /reps/);
    assert.throws(() => readWeighIn({ id: "bad", date: "2026-12-02", weight: -2, unit: "kg" }), /weight/);

    state = plannerReducer(state, { type: "save-workout", workout }, now, () => "next-lift");
    assert.equal(state.tasks.find(({ id }) => id === "scheduled-lift").done, true);
    assert.equal(state.tasks.find(({ id }) => id === "next-lift").scheduledFor, "2026-12-09T18:00");
    assert.equal(state.fitness.bookings.find(({ taskId }) => taskId === "next-lift").routineId, "strength");
    assert.strictEqual(plannerReducer(state, { type: "save-workout", workout: { ...workout, id: "duplicate" } }, now), state);
    state = plannerReducer(state, { type: "save-weigh-in", weighIn: readWeighIn({ id: "weight", date: "2026-12-02", weight: 78.4, unit: "kg" }) }, now);
    assert.equal(workoutsThisWeek(state.fitness, "strength", "2026-12-03"), 1);
    assert.equal(workoutsThisWeek(state.fitness, "strength", "2026-12-07"), 0);

    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.deepEqual(restored.fitness, state.fitness);
    const deletedRoutine = plannerReducer(restored, { type: "delete-routine", id: "strength" }, now);
    assert.equal(deletedRoutine.fitness.workouts[0].routineId, null);
    assert.equal(deletedRoutine.fitness.workouts[0].routineName, "Strength");
    assert.equal(deletedRoutine.fitness.bookings.length, 0);
    assert.ok(deletedRoutine.tasks.some(({ id }) => id === "next-lift"));
  } finally {
    database.close();
  }
});

test("nutrition targets and weekly grocery checkoffs survive migration and backup", async () => {
  const { emptyNutrients, groceryList, plannedNutrients, readMeal, readNutrients } = require("../.test-build/nutrition.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN nutrition; ALTER TABLE profile DROP COLUMN faith; ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 9;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    assert.deepEqual(previous.state.nutrition.targets, emptyNutrients());
    const targets = readNutrients({ ...emptyNutrients(), calories: 2100, protein: 120 });
    assert.throws(() => readNutrients({ ...targets, fat: -1 }), /Fat/);
    let state = plannerReducer(previous.state, { type: "set-nutrition-targets", targets }, now);
    const meal = readMeal({ id: "rice", title: "Rice bowl", date: "2026-12-01", slot: "dinner",
      ingredients: ["Brown rice", "Peppers", " brown  RICE "], nutrition: { ...emptyNutrients(), calories: 500, protein: 30 } });
    const nextMeal = readMeal({ ...meal, id: "chicken", date: "2026-12-02", ingredients: ["brown  rice", "Chicken"] });
    const later = readMeal({ ...meal, id: "later", date: "2026-12-08", ingredients: ["Brown rice"] });
    for (const item of [meal, nextMeal, later]) state = plannerReducer(state, { type: "save-meal", meal: item }, now);
    assert.deepEqual(plannedNutrients([meal, nextMeal]), { calories: 1000, protein: 60, carbs: null, fat: null });
    assert.throws(() => readMeal({ ...meal, date: "2026-02-30" }), /meal date/);
    assert.deepEqual(groceryList(state.nutrition.meals, "2026-12-01").find(({ key }) => key === "brown rice"), {
      key: "brown rice", name: "Brown rice", meals: 2,
    });
    const check = { type: "set-grocery-check", week: "2026-11-30", ingredient: "brown rice", checked: true };
    state = plannerReducer(state, check, now);
    assert.strictEqual(plannerReducer(state, check, now), state);
    assert.strictEqual(plannerReducer(state, { ...check, ingredient: "unplanned item" }, now), state);

    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.deepEqual(restored.nutrition, state.nutrition);
    assert.deepEqual(restored.nutrition.groceryChecks, [{ week: "2026-11-30", ingredient: "brown rice" }]);
    const oneMealRemoved = plannerReducer(restored, { type: "delete-meal", id: meal.id }, now);
    assert.equal(oneMealRemoved.nutrition.groceryChecks.length, 1);
    const bothRemoved = plannerReducer(oneMealRemoved, { type: "delete-meal", id: nextMeal.id }, now);
    assert.deepEqual(bothRemoved.nutrition.groceryChecks, []);
    assert.equal(groceryList(bothRemoved.nutrition.meals, later.date).length, 1);
  } finally {
    database.close();
  }
});

test("Faith records and linked ministry tasks survive migration, backup, and recurrence", async () => {
  const { readFaithStudy, readReadingPlan } = require("../.test-build/faith.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN faith; ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 10;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    assert.deepEqual(previous.state.faith, { readingPlans: [], prayers: [], studies: [], commitments: [] });
    const plan = readReadingPlan({ id: "john", title: "Read John", passages: [{ id: "one", reference: "John 1", done: false }] });
    assert.throws(() => readReadingPlan({ ...plan, passages: [] }), /at least one passage/);
    let state = plannerReducer(previous.state, { type: "save-reading-plan", plan }, now);
    state = plannerReducer(state, { type: "set-reading-progress", id: "john", passageId: "one", done: true }, now);
    state = plannerReducer(state, { type: "save-reading-plan", plan: { ...plan, title: "Gospel reading" } }, now);
    assert.equal(state.faith.readingPlans[0].passages[0].done, true);
    state = plannerReducer(state, { type: "save-prayer", prayer: { id: "prayer", title: "Family", notes: "Check in" } }, now);
    state = plannerReducer(state, { type: "mark-prayed", id: "prayer" }, now);
    state = plannerReducer(state, { type: "set-prayer-answered", id: "prayer", answered: true }, now);
    for (const kind of ["scripture", "apologetics"]) {
      const study = readFaithStudy({ id: kind, kind, title: "Study topic", date: "2026-11-29", reference: "John 1", notes: "Session notes" });
      state = plannerReducer(state, { type: "save-faith-study", study }, now);
    }
    for (const kind of ["sermon", "ministry", "preaching"]) {
      state = plannerReducer(state, { type: "create-faith-commitment", commitment: { taskId: kind, kind },
        title: "Sunday service", timing: { dueDate: "2026-12-06", estimateMinutes: 30 } }, now);
    }
    assert.equal(state.tasks.find(({ id }) => id === "sermon").title, "Sermon preparation · Sunday service");
    assert.equal(state.tasks.find(({ id }) => id === "preaching").area, "Ministry");
    state = plannerReducer(state, { type: "schedule-task", id: "ministry", scheduledFor: "2026-12-06T09:00",
      planning: { repeat: "weekly", scheduleReminder: 10, deadlineReminder: null } }, now);
    state = plannerReducer(state, { type: "toggle-task", id: "ministry" }, now, () => "next-ministry");
    assert.equal(state.tasks.find(({ id }) => id === "next-ministry").scheduledFor, "2026-12-13T09:00");
    assert.equal(state.faith.commitments.find(({ taskId }) => taskId === "next-ministry").kind, "ministry");

    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.deepEqual(restored.faith, state.faith);
    assert.equal(restored.faith.prayers[0].lastPrayedOn, "2026-11-29");
    assert.equal(restored.faith.prayers[0].answered, true);
    const removed = plannerReducer(restored, { type: "delete-task", id: "next-ministry" }, now);
    assert.equal(removed.faith.commitments.some(({ taskId }) => taskId === "next-ministry"), false);
  } finally {
    database.close();
  }
});

test("Personal entries retain Calendar dates and reminders through recurrence, migration, and restore", async () => {
  const { taskReminders } = require("../.test-build/task-automation.js");
  const { mergeImport, parseSnapshot } = require("../.test-build/persistence/backup.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN personal; ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 11;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    const emptyPersonal = { items: [], notes: [] };
    assert.deepEqual(previous.state.personal, emptyPersonal);
    const { personal: _unused, ...oldSnapshot } = previous.state;
    assert.deepEqual(parseSnapshot(oldSnapshot).state.personal, emptyPersonal);

    const item = { taskId: "routine", kind: "routine", person: " Alex ", details: " Wipe down and refill " };
    const planning = { repeat: "weekly", scheduleReminder: 10, deadlineReminder: 0 };
    const createRoutine = { type: "save-personal-item", item, title: "Kitchen reset",
      timing: { dueDate: "2026-12-02", estimateMinutes: 20 }, planning };
    let state = plannerReducer(previous.state, createRoutine, now);
    assert.equal(state.tasks.find(({ id }) => id === "routine").area, "Personal");
    assert.equal(state.personal.items[0].person, "Alex");
    assert.equal(taskReminders(state.tasks).find(({ id }) => id === "routine-deadline").at, new Date(2026, 11, 2, 9).getTime());
    state = plannerReducer(state, { type: "schedule-task", id: "routine", scheduledFor: "2026-12-03T14:00", planning }, now);
    assert.equal(state.tasks.find(({ id }) => id === "routine").dueDate, "2026-12-03");

    state = plannerReducer(state, { ...createRoutine, timing: { dueDate: "2026-12-04", estimateMinutes: 30 } }, now);
    assert.equal(state.tasks.find(({ id }) => id === "routine").scheduledFor, "2026-12-04T14:00");
    assert.equal(state.personal.items.length, 1);
    assert.equal(taskReminders(state.tasks).find(({ id }) => id === "routine-schedule").at, new Date(2026, 11, 4, 13, 50).getTime());

    state = plannerReducer(state, { type: "toggle-task", id: "routine" }, now, () => "next-routine");
    const next = state.tasks.find(({ id }) => id === "next-routine");
    assert.equal(next.scheduledFor, "2026-12-11T14:00");
    assert.equal(next.dueDate, "2026-12-11");
    assert.deepEqual(state.personal.items[1], { taskId: "next-routine", kind: "routine", person: "Alex", details: "Wipe down and refill" });
    assert.deepEqual(taskReminders(state.tasks).map(({ id }) => id), ["next-routine-deadline", "next-routine-schedule"]);

    state = plannerReducer(state, { type: "schedule-task", id: "next-routine", scheduledFor: null }, now);
    const allDay = state.tasks.find(({ id }) => id === "next-routine");
    assert.equal(allDay.dueDate, "2026-12-11");
    assert.equal(allDay.scheduledFor, null);
    assert.deepEqual(taskReminders(state.tasks).map(({ id }) => id), ["next-routine-deadline"]);

    const note = { id: "note", title: "Weekend plans", body: "Bring a bag." };
    state = plannerReducer(state, { type: "save-personal-note", note }, now);
    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state));
    assert.deepEqual(restored.state.personal, state.personal);
    assert.deepEqual(mergeImport(previous.state, restored, now).state.personal, state.personal);
    assert.deepEqual(mergeImport(restored.state, restored, now).state.personal, state.personal);
    const withoutTask = plannerReducer(restored.state, { type: "delete-task", id: "next-routine" }, now);
    const withoutNote = plannerReducer(withoutTask, { type: "delete-personal-note", id: "note" }, now);
    assert.deepEqual(withoutNote.personal, { items: [state.personal.items[0]], notes: [] });
  } finally {
    database.close();
  }
});

test("reading items and language goals reuse study sessions, task links, and planner backups", async () => {
  const { readStudyPlan, readStudySession } = require("../.test-build/career.js");
  const { mergeImport } = require("../.test-build/persistence/backup.js");
  const database = new DatabaseSync(":memory:");
  try {
    const common = { status: "in-progress", goal: "", targetMinutes: null, nextStudyAction: "", sessions: [] };
    const reading = { list: " Weekend reads ", author: "A. Reader", pagesRead: 15, totalPages: 120 };
    const book = { ...common, kind: "reading", title: "Field notes", reading, nextStudyAction: "Read the second chapter" };
    const language = { ...common, kind: "language", title: "Order lunch comfortably", language: " Spanish ", targetMinutes: 200 };
    for (const pagesRead of [-1, 15.5, 121]) {
      assert.throws(() => readStudyPlan({ ...book, reading: { ...reading, pagesRead } }, "invalid"), /pages/i);
    }
    assert.throws(() => readStudyPlan({ ...language, language: "" }, "invalid"), /Language/);
    const session = { date: "2026-11-29", minutes: 20, notes: "Practiced a sample dialogue." };
    assert.throws(() => readStudySession({ ...session, practice: "other" }, "invalid"), /practice type/);
    assert.deepEqual(readStudySession(session, "legacy"), { id: "legacy", ...session });

    const apply = (state, action) => plannerReducer(state, action, now, () => "read-chapter");
    let state = apply(linkedState(), { type: "save-study-plan", plan: readStudyPlan(book, "book") });
    state = apply(state, { type: "save-study-plan", plan: readStudyPlan(language, "spanish") });
    state = apply(state, { type: "save-study-session", id: "book", session: readStudySession({ ...session, notes: "Chapter two." }, "reading-session") });
    state = apply(state, { type: "create-study-task", id: "book" });
    state = apply(state, { type: "bring-task-to-today", id: "read-chapter" });
    state = apply(state, { type: "save-study-plan", plan: readStudyPlan({ ...book, reading: { ...reading, pagesRead: 45 } }, "book") });
    state = apply(state, { type: "save-study-session", id: "spanish",
      session: readStudySession({ ...session, practice: "speaking" }, "speaking-session") });

    const repo = await openSqliteRepository(connection(database));
    await repo.save(null, document(state));
    const restored = readBackup(encodeBackup((await repo.load()).state));
    assert.deepEqual(restored.state.career.studyPlans, state.career.studyPlans);
    const [savedBook, savedGoal] = restored.state.career.studyPlans;
    assert.deepEqual(savedBook.reading, { ...reading, list: "Weekend reads", pagesRead: 45 });
    assert.equal(savedBook.sessions[0].notes, "Chapter two.");
    assert.equal(savedBook.studyTaskId, "read-chapter");
    assert.equal(restored.state.tasks.find(({ id }) => id === "read-chapter").today, true);
    assert.equal(savedGoal.language, "Spanish");
    assert.equal(savedGoal.sessions[0].practice, "speaking");
    const extra = apply(restored.state, { type: "save-study-session", id: "spanish",
      session: readStudySession({ ...session, practice: "listening" }, "listening-session") });
    const merged = mergeImport(restored.state, { state: extra, notes: [] }, now);
    assert.deepEqual(merged.state.career.studyPlans[1].sessions.map(({ practice }) => practice), ["speaking", "listening"]);
  } finally {
    database.close();
  }
});

test("task time logs survive SQLite migration and backup without carrying into recurring successors", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    let state = plannerReducer(linkedState(), { type: "capture-task", id: "repeat", title: "Repeat", area: "Life",
      timing: { dueDate: "2026-11-29", estimateMinutes: 30 } }, now);
    await original.save(null, document(state));
    database.exec("ALTER TABLE tasks DROP COLUMN time_spent_minutes; ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 12;");
    const repo = await openSqliteRepository(connection(database));
    const before = await repo.load();
    assert.equal(before.state.tasks.find(({ id }) => id === "repeat").timeSpentMinutes, undefined);

    const log = { type: "set-task-time", id: "repeat", minutes: 23 };
    const toggle = { type: "toggle-task", id: "repeat" };
    assert.strictEqual(plannerReducer(before.state, log, now), before.state);
    state = plannerReducer(before.state, toggle, now);
    assert.strictEqual(plannerReducer(state, { ...log, minutes: 2.5 }, now), state);
    state = plannerReducer(state, log, now);
    assert.strictEqual(plannerReducer(state, log, now), state);
    state = plannerReducer(state, { type: "edit-task", id: "repeat", title: "Repeat",
      planning: { repeat: "weekly", scheduleReminder: null, deadlineReminder: null } }, now);
    const reopened = plannerReducer(state, toggle, now);
    state = plannerReducer(reopened, toggle, now, () => "next-repeat");
    await repo.save(before, { ...before, revision: before.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state)).state;
    assert.equal(restored.tasks.find(({ id }) => id === "repeat").timeSpentMinutes, 23);
    const successor = restored.tasks.find(({ id }) => id === "next-repeat");
    assert.equal(successor.timeSpentMinutes, undefined);
    const cleared = plannerReducer(restored, { ...log, minutes: null }, now);
    assert.equal(cleared.tasks.find(({ id }) => id === "repeat").timeSpentMinutes, undefined);
  } finally {
    database.close();
  }
});

test("daily and weekly review snapshots survive rollover, planner edits, and backup restore", async () => {
  const { advanceDay } = require("../.test-build/planner.js");
  const { buildReviewDraft } = require("../.test-build/review-history.js");
  const { mergeImport } = require("../.test-build/persistence/backup.js");
  const database = new DatabaseSync(":memory:");
  try {
    const monday = new Date(2026, 10, 30, 14);
    const tuesday = new Date(2026, 11, 1, 9);
    let state = advanceDay(linkedState(), monday);
    for (const [id, title] of [["done", "Finish draft"], ["pending", "Check references"]]) {
      state = plannerReducer(state, { type: "capture-task", id, title, area: "Life" }, monday);
      state = plannerReducer(state, { type: "bring-task-to-today", id }, monday);
    }
    state = plannerReducer(state, { type: "toggle-task", id: "done" }, monday);
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(state));
    database.exec("ALTER TABLE profile DROP COLUMN review_history; ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 13;");
    const repo = await openSqliteRepository(connection(database));
    const before = await repo.load();
    assert.deepEqual(before.state.reviewHistory, { saved: [], rollovers: [] });

    state = advanceDay(before.state, tuesday);
    assert.strictEqual(advanceDay(state, tuesday), state);
    const previousDay = buildReviewDraft(state, tuesday, "daily", "2026-11-30");
    assert.deepEqual(previousDay.completed.map(({ taskId }) => taskId), ["done"]);
    assert.deepEqual(previousDay.slipped.map(({ taskId }) => taskId), ["pending"]);
    const daily = { type: "save-review", kind: "daily", start: "2026-11-30", carryTaskIds: ["pending", "missing"], note: " Double-check the citations. " };
    state = plannerReducer(state, daily, tuesday);
    assert.deepEqual(buildReviewDraft(state, tuesday, "daily", "2026-12-01").carry, [{
      taskId: "pending", title: "Check references", area: "Life", fromEarlierReview: true,
    }]);
    assert.strictEqual(plannerReducer(state, { ...daily, start: "2026-12-02" }, tuesday), state);
    assert.strictEqual(plannerReducer(state, { ...daily, kind: "weekly", start: "2026-12-01" }, tuesday), state);
    state = plannerReducer(state, { ...daily, note: "Review the citations." }, tuesday);
    state = plannerReducer(state, { ...daily, kind: "weekly", note: "Prepare the next draft." }, tuesday);
    assert.equal(state.reviewHistory.saved.length, 2);
    state = plannerReducer(state, { type: "delete-task", id: "pending" }, tuesday);
    assert.equal(buildReviewDraft(state, tuesday, "daily", "2026-12-01").carry.length, 0);

    await repo.save(before, { ...before, revision: before.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state));
    assert.deepEqual(restored.state.reviewHistory, state.reviewHistory);
    assert.deepEqual(mergeImport(restored.state, restored, tuesday).state.reviewHistory, state.reviewHistory);
    const saved = restored.state.reviewHistory.saved.find(({ kind }) => kind === "daily");
    assert.equal(saved.note, "Review the citations.");
    assert.deepEqual(saved.carryForward.map(({ title }) => title), ["Check references"]);
    assert.deepEqual(saved.slipped.map(({ taskId }) => taskId), ["pending"]);
  } finally {
    database.close();
  }
});

test("review reminder preferences default to off on upgrade and survive planner backup", async () => {
  const { mergeImport } = require("../.test-build/persistence/backup.js");
  const { defaultReviewReminders } = require("../.test-build/review-reminders.js");
  const database = new DatabaseSync(":memory:");
  try {
    const original = await openSqliteRepository(connection(database));
    await original.save(null, document(linkedState()));
    database.exec("ALTER TABLE profile DROP COLUMN review_reminders; PRAGMA user_version = 14;");
    const repo = await openSqliteRepository(connection(database));
    const previous = await repo.load();
    assert.deepEqual(previous.state.reviewReminders, defaultReviewReminders());

    const settings = { daily: { enabled: true, time: "20:30" }, weekly: { enabled: true, time: "17:00", weekday: 6 } };
    const state = plannerReducer(previous.state, { type: "set-review-reminders", settings }, now);
    await repo.save(previous, { ...previous, revision: previous.revision + 1, state });
    const restored = readBackup(encodeBackup((await repo.load()).state));
    assert.deepEqual(restored.state.reviewReminders, settings);
    assert.deepEqual(mergeImport(previous.state, restored, now).state.reviewReminders, defaultReviewReminders());
  } finally {
    database.close();
  }
});
