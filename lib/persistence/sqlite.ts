import type { AppState, Goal, Idea, Project, Task } from "../data";
import { readCareer, withCareerTaskLinks } from "../career";
import { readPortfolio, withPortfolioLinks } from "../portfolio";
import { readMilestones, withMilestoneLinks } from "../milestones";
import { readFitness, withFitnessLinks } from "../fitness";
import { readNutrition } from "../nutrition";
import { readFaith, withFaithTaskLinks } from "../faith";
import { readPersonal, withPersonalTaskLinks } from "../personal";
import { readReviewHistory } from "../review-history";
import { readReviewReminders } from "../review-reminders";
import { withLinkedProgress } from "../progress";
import { readTaskAutomation } from "../task-automation";
import { PlannerConflict, type PlannerDocument, type PlannerRepository } from "./repository";

type SqlValue = string | number | null;

export type SqliteConnection = {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, ...values: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...values: SqlValue[]): Promise<T[]>;
  runAsync(sql: string, ...values: SqlValue[]): Promise<unknown>;
  withTransactionAsync(callback: () => Promise<void>): Promise<void>;
};

type ProfileRow = {
  revision: number;
  name: string;
  quarantine_days: number;
  onboarded: number;
  day_key: string;
  cleared_inbox: number;
  chose_tomorrow: number;
  archived_one: number;
  imported_sources: string;
  recovery: string | null;
  capacity_day: string | null;
  capacity_minutes: number | null;
  career: string | null;
  portfolio: string | null;
  milestones: string | null;
  fitness: string | null;
  nutrition: string | null;
  faith: string | null;
  personal: string | null;
  review_history: string | null;
  review_reminders: string | null;
};

const migrations = [
  `CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL CHECK (revision > 0),
    name TEXT NOT NULL,
    quarantine_days INTEGER NOT NULL CHECK (quarantine_days >= 0),
    onboarded INTEGER NOT NULL CHECK (onboarded IN (0, 1)),
    day_key TEXT NOT NULL,
    cleared_inbox INTEGER NOT NULL CHECK (cleared_inbox IN (0, 1)),
    chose_tomorrow INTEGER NOT NULL CHECK (chose_tomorrow IN (0, 1)),
    archived_one INTEGER NOT NULL CHECK (archived_one IN (0, 1)),
    imported_sources TEXT NOT NULL,
    recovery TEXT
  );
  CREATE TABLE areas (
    name TEXT PRIMARY KEY NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    list_position INTEGER NOT NULL
  );
  CREATE TABLE projects (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    area TEXT NOT NULL REFERENCES areas(name) DEFERRABLE INITIALLY DEFERRED,
    status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'maintain', 'archived')),
    list_position INTEGER NOT NULL
  );
  CREATE TABLE goals (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    note TEXT NOT NULL,
    area TEXT NOT NULL REFERENCES areas(name) DEFERRABLE INITIALLY DEFERRED,
    project_id TEXT REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED,
    status TEXT NOT NULL CHECK (status IN ('active', 'reached', 'released')),
    list_position INTEGER NOT NULL
  );
  CREATE TABLE ideas (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    area TEXT NOT NULL REFERENCES areas(name) DEFERRABLE INITIALLY DEFERRED,
    status TEXT NOT NULL CHECK (status IN ('quarantined', 'reviewing', 'archived')),
    captured_at TEXT NOT NULL,
    list_position INTEGER NOT NULL
  );
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    area TEXT NOT NULL REFERENCES areas(name) DEFERRABLE INITIALLY DEFERRED,
    project_id TEXT REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED,
    goal_id TEXT REFERENCES goals(id) DEFERRABLE INITIALLY DEFERRED,
    done INTEGER NOT NULL CHECK (done IN (0, 1)),
    completed_at TEXT,
    sort_order INTEGER NOT NULL,
    list_position INTEGER NOT NULL
  );
  CREATE TABLE day_plan_entries (
    task_id TEXT PRIMARY KEY NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL
  );
  CREATE INDEX projects_area ON projects(area);
  CREATE INDEX goals_area ON goals(area);
  CREATE INDEX goals_project ON goals(project_id);
  CREATE INDEX ideas_area ON ideas(area);
  CREATE INDEX tasks_area ON tasks(area);
  CREATE INDEX tasks_project ON tasks(project_id);
  CREATE INDEX tasks_goal ON tasks(goal_id);
  CREATE INDEX day_plan_date ON day_plan_entries(day_key);`,
  `ALTER TABLE areas ADD COLUMN hidden_in_life INTEGER NOT NULL DEFAULT 0
    CHECK (hidden_in_life IN (0, 1));`,
  `ALTER TABLE tasks ADD COLUMN due_date TEXT;
   ALTER TABLE tasks ADD COLUMN estimate_minutes INTEGER
     CHECK (estimate_minutes IS NULL OR (typeof(estimate_minutes) = 'integer' AND estimate_minutes BETWEEN 1 AND 9007199254740991));`,
  "ALTER TABLE tasks ADD COLUMN scheduled_for TEXT;",
  `ALTER TABLE tasks ADD COLUMN automation TEXT;
   ALTER TABLE profile ADD COLUMN capacity_day TEXT;
   ALTER TABLE profile ADD COLUMN capacity_minutes INTEGER CHECK (capacity_minutes BETWEEN 0 AND 1440);`,
  "ALTER TABLE profile ADD COLUMN career TEXT;",
  "ALTER TABLE profile ADD COLUMN portfolio TEXT;",
  "ALTER TABLE profile ADD COLUMN milestones TEXT;",
  "ALTER TABLE profile ADD COLUMN fitness TEXT;",
  "ALTER TABLE profile ADD COLUMN nutrition TEXT;",
  "ALTER TABLE profile ADD COLUMN faith TEXT;",
  "ALTER TABLE profile ADD COLUMN personal TEXT;",
  `ALTER TABLE tasks ADD COLUMN time_spent_minutes INTEGER
    CHECK (time_spent_minutes IS NULL OR (typeof(time_spent_minutes) = 'integer' AND time_spent_minutes BETWEEN 1 AND 9007199254740991));`,
  "ALTER TABLE profile ADD COLUMN review_history TEXT;",
  "ALTER TABLE profile ADD COLUMN review_reminders TEXT;",
];

async function migrate(db: SqliteConnection) {
  await db.execAsync("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const { user_version: version } = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version") ?? { user_version: 0 };
  if (version > migrations.length) throw new Error("This planner needs a newer version of Limiqo.");
  for (let index = version; index < migrations.length; index += 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(migrations[index]);
      await db.execAsync(`PRAGMA user_version = ${index + 1}`);
    });
  }
}

async function saveRows<T>(
  db: SqliteConnection,
  table: string,
  columns: string[],
  previous: T[],
  next: T[],
  values: (item: T, index: number) => SqlValue[],
) {
  const writes = next.map(values);
  const keys = new Set(writes.map(([key]) => key));
  const oldRows = new Map(previous.map(values).map((row) => [row[0], row]));
  for (const key of oldRows.keys()) {
    if (!keys.has(key)) await db.runAsync(`DELETE FROM ${table} WHERE ${columns[0]} = ?`, key);
  }
  const placeholders = columns.map(() => "?").join(", ");
  const update = columns.slice(1).map((name) => `${name} = excluded.${name}`).join(", ");
  const sql = `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${columns[0]}) DO UPDATE SET ${update}`;
  for (const row of writes) {
    const old = oldRows.get(row[0]);
    if (!old || row.some((value, index) => old[index] !== value)) {
      await db.runAsync(sql, ...row);
    }
  }
}

async function saveLists(db: SqliteConnection, previous: AppState | undefined, next: AppState) {
  // The planner updates links along with parents. SQLite checks those links at commit.
  function areaRows(state: AppState | undefined) {
    const hidden = new Set(state?.hiddenAreas);
    return state?.areas.map((name) => ({ name, hidden: hidden.has(name) })) ?? [];
  }

  await saveRows(db, "areas", ["name", "normalized_name", "list_position", "hidden_in_life"], areaRows(previous), areaRows(next),
    ({ name, hidden }, index) => [name, name.trim().toLowerCase(), index, Number(hidden)]);
  await saveRows(db, "projects", ["id", "name", "description", "area", "status", "list_position"], previous?.projects ?? [], next.projects,
    (project, index) => [project.id, project.name, project.description, project.area, project.status, index]);
  await saveRows(db, "goals", ["id", "title", "note", "area", "project_id", "status", "list_position"], previous?.goals ?? [], next.goals,
    (goal, index) => [goal.id, goal.title, goal.note, goal.area, goal.projectId, goal.status, index]);
  await saveRows(db, "ideas", ["id", "title", "description", "area", "status", "captured_at", "list_position"], previous?.ideas ?? [], next.ideas,
    (idea, index) => [idea.id, idea.title, idea.description, idea.area, idea.status, idea.capturedAt, index]);
  await saveRows(db, "tasks", [
    "id", "title", "area", "project_id", "goal_id", "done", "completed_at", "sort_order", "list_position",
    "due_date", "estimate_minutes", "scheduled_for", "automation", "time_spent_minutes",
  ], previous?.tasks ?? [], next.tasks, (task, index) => [
    task.id, task.title, task.area, task.projectId, task.goalId, Number(task.done), task.completedAt ?? null,
    task.order, index, task.dueDate ?? null, task.estimateMinutes ?? null, task.scheduledFor ?? null,
    task.automation ? JSON.stringify(task.automation) : null, task.timeSpentMinutes ?? null,
  ]);

  function plan(state: AppState | undefined) {
    return state?.tasks.filter((task) => task.today).map((task) => ({ id: task.id, day: state.user.dayKey })) ?? [];
  }
  await saveRows(db, "day_plan_entries", ["task_id", "day_key"], plan(previous), plan(next),
    (entry) => [entry.id, entry.day]);
}

export async function openSqliteRepository(db: SqliteConnection): Promise<PlannerRepository> {
  await migrate(db);

  let queue = Promise.resolve();
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const next = queue.then(operation);
    queue = next.then(() => undefined, () => undefined);
    return next;
  }

  return {
    load: () => serialize(async () => {
      let result: PlannerDocument | null = null;
      await db.withTransactionAsync(async () => {
        const profile = await db.getFirstAsync<ProfileRow>("SELECT * FROM profile WHERE id = 1");
        if (!profile) return;

        const areas = await db.getAllAsync<{ name: string; hidden_in_life: number }>(
          "SELECT name, hidden_in_life FROM areas ORDER BY list_position",
        );
        const projects = await db.getAllAsync<Project>(
          "SELECT id, name, description, area, status, 0 AS progress FROM projects ORDER BY list_position",
        );
        const goals = await db.getAllAsync<Goal>(
          "SELECT id, title, note, area, project_id AS projectId, status, 0 AS progress FROM goals ORDER BY list_position",
        );
        const ideas = await db.getAllAsync<Idea>(
          "SELECT id, title, description, area, status, captured_at AS capturedAt FROM ideas ORDER BY list_position",
        );
        const tasks = await db.getAllAsync<Omit<Task, "today" | "done" | "automation" | "timeSpentMinutes"> & { today: number; done: number; automation: string | null; timeSpentMinutes: number | null }>(
          `SELECT tasks.id, title, area, project_id AS projectId, goal_id AS goalId, done,
            completed_at AS completedAt, sort_order AS "order", plan.task_id IS NOT NULL AS today,
            due_date AS dueDate, estimate_minutes AS estimateMinutes, scheduled_for AS scheduledFor, automation, time_spent_minutes AS timeSpentMinutes
           FROM tasks LEFT JOIN day_plan_entries AS plan ON plan.task_id = tasks.id AND plan.day_key = ?
           ORDER BY list_position`, profile.day_key,
        );
        const career = withCareerTaskLinks(readCareer(profile.career === null ? undefined : JSON.parse(profile.career)), tasks);
        const portfolio = withPortfolioLinks(readPortfolio(profile.portfolio === null ? undefined : JSON.parse(profile.portfolio)), projects, tasks);
        result = {
          revision: profile.revision,
          importedSources: JSON.parse(profile.imported_sources) as string[],
          recovery: profile.recovery,
          state: withLinkedProgress({
            user: {
              name: profile.name, quarantineDays: profile.quarantine_days, dayKey: profile.day_key, onboarded: Boolean(profile.onboarded),
              ...(profile.capacity_day && profile.capacity_minutes !== null
                ? { capacity: { day: profile.capacity_day, minutes: profile.capacity_minutes } } : {}),
            },
            reviewHistory: readReviewHistory(profile.review_history === null ? undefined : JSON.parse(profile.review_history)),
            reviewReminders: readReviewReminders(profile.review_reminders === null ? undefined : JSON.parse(profile.review_reminders)),
            review: { clearedInbox: Boolean(profile.cleared_inbox), choseTomorrow: Boolean(profile.chose_tomorrow), archivedOne: Boolean(profile.archived_one) },
            areas: areas.map(({ name }) => name),
            hiddenAreas: areas.filter(({ hidden_in_life }) => hidden_in_life).map(({ name }) => name),
            projects,
            goals,
            ideas,
            career,
            portfolio,
            milestones: withMilestoneLinks(readMilestones(profile.milestones === null ? undefined : JSON.parse(profile.milestones)),
              { career, portfolio, projects, tasks }),
            fitness: withFitnessLinks(readFitness(profile.fitness === null ? undefined : JSON.parse(profile.fitness)), tasks),
            nutrition: readNutrition(profile.nutrition === null ? undefined : JSON.parse(profile.nutrition)),
            faith: withFaithTaskLinks(readFaith(profile.faith === null ? undefined : JSON.parse(profile.faith)), tasks),
            personal: withPersonalTaskLinks(readPersonal(profile.personal === null ? undefined : JSON.parse(profile.personal)), tasks),
            tasks: tasks.map(({ automation, timeSpentMinutes, ...task }) => {
              const options = automation && readTaskAutomation(JSON.parse(automation));
              return {
                ...task, today: Boolean(task.today), done: Boolean(task.done),
                ...(options ? { automation: options } : {}),
                ...(timeSpentMinutes === null ? {} : { timeSpentMinutes }),
              };
            }),
          }),
        };
      });
      return result;
    }),
    save: (previous, next) => serialize(async () => {
      await db.withTransactionAsync(async () => {
        const profile = await db.getFirstAsync<{ revision: number }>("SELECT revision FROM profile WHERE id = 1");
        if (profile?.revision !== previous?.revision) throw new PlannerConflict();
        const { user, review } = next.state;
        await db.runAsync(
          `INSERT INTO profile (id, revision, name, quarantine_days, onboarded, day_key, cleared_inbox,
            chose_tomorrow, archived_one, imported_sources, recovery, capacity_day, capacity_minutes, career, portfolio, milestones, fitness, nutrition, faith, personal, review_history, review_reminders)
           VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET revision = excluded.revision, name = excluded.name,
            quarantine_days = excluded.quarantine_days, onboarded = excluded.onboarded, day_key = excluded.day_key,
            cleared_inbox = excluded.cleared_inbox, chose_tomorrow = excluded.chose_tomorrow,
            archived_one = excluded.archived_one, imported_sources = excluded.imported_sources, recovery = excluded.recovery,
            capacity_day = excluded.capacity_day, capacity_minutes = excluded.capacity_minutes, career = excluded.career,
            portfolio = excluded.portfolio, milestones = excluded.milestones, fitness = excluded.fitness, nutrition = excluded.nutrition,
            faith = excluded.faith, personal = excluded.personal, review_history = excluded.review_history,
            review_reminders = excluded.review_reminders`,
          next.revision, user.name, user.quarantineDays, Number(user.onboarded), user.dayKey, Number(review.clearedInbox),
          Number(review.choseTomorrow), Number(review.archivedOne), JSON.stringify(next.importedSources), next.recovery,
          user.capacity?.day ?? null, user.capacity?.minutes ?? null, JSON.stringify(next.state.career),
          JSON.stringify(next.state.portfolio),
          JSON.stringify(next.state.milestones),
          JSON.stringify(next.state.fitness),
          JSON.stringify(next.state.nutrition),
          JSON.stringify(next.state.faith),
          JSON.stringify(next.state.personal),
          JSON.stringify(next.state.reviewHistory),
          JSON.stringify(next.state.reviewReminders),
        );
        await saveLists(db, previous?.state, next.state);
      });
    }),
  };
}
