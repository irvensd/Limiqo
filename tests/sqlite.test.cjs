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
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 2);
    assert.equal(database.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  } finally {
    database.close();
  }
});

test("SQLite reopens with linked records, selection, review and recovery intact", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "limiqo-sqlite-"));
  const file = join(folder, "planner.db");
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const state = linkedState();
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
    assert.deepEqual(result.state, readBackup(encodeBackup(state)).state);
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
    assert.equal(database.prepare("PRAGMA user_version").get().user_version, 2);
    assert.equal(database.prepare("SELECT hidden_in_life FROM areas WHERE name = ?").get("Original").hidden_in_life, 0);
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
