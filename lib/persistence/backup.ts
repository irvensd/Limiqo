import { DEFAULT_AREAS, type AppState, type Task } from "../data";
import { readCareer, withCareerTaskLinks } from "../career";
import { readPortfolio, withPortfolioLinks } from "../portfolio";
import { readMilestones, withMilestoneLinks } from "../milestones";
import { readFitness, withFitnessLinks } from "../fitness";
import { readNutrition } from "../nutrition";
import { readFaith, withFaithTaskLinks } from "../faith";
import { readPersonal, withPersonalTaskLinks } from "../personal";
import { mergeReviewHistory, readReviewHistory, recordUnfinishedPriorities } from "../review-history";
import { readReviewReminders } from "../review-reminders";
import { localDateKey } from "../helpers";
import { withLinkedProgress } from "../progress";
import { isScheduledTime } from "../schedule";
import { readTaskAutomation } from "../task-automation";
import { isDateKey, isEstimateMinutes } from "../task-timing";

const FORMAT = "limiqo-planner";
const VERSION = 1;

export type ImportPreview = { state: AppState; notes: string[] };

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string, nonempty = false): string {
  if (typeof value !== "string" || (nonempty && !value.trim())) {
    throw new Error(`${label} is missing or invalid.`);
  }
  return value;
}

function bool(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") throw new Error(`${label} must be true or false.`);
  return value;
}

function integer(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a whole number.`);
  }
  return value;
}

function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`);
  return value;
}

function rows<T extends { id: string }>(
  value: unknown,
  label: string,
  read: (row: Record<string, unknown>, id: string) => T,
): T[] {
  const seen = new Set<string>();
  return list(value, label).map((entry) => {
    const row = object(entry, label);
    const id = text(row.id, `${label} ID`, true);
    if (seen.has(id)) throw new Error(`${label} contains duplicate IDs.`);
    seen.add(id);
    return read(row, id);
  });
}

function status<const T extends string>(value: unknown, options: readonly T[], label: string): T {
  const match = options.find((item) => item === value);
  if (!match) throw new Error(`${label} has an unknown status.`);
  return match;
}

function timestamp(value: unknown, label: string): string {
  const date = text(value, label, true);
  if (!Number.isFinite(Date.parse(date))) throw new Error(`${label} has an invalid date.`);
  return date;
}

function dayKey(value: unknown): string {
  const day = text(value, "Planning day");
  if (!day) return "";
  if (!isDateKey(day)) throw new Error("Planning day has an invalid date.");
  return day;
}

function json(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("This data is not valid JSON.");
  }
}

export function parseSnapshot(value: unknown, legacy = false): ImportPreview {
  const root = object(value, "Planner data");
  const user = object(root.user, "Profile");
  const review = object(root.review ?? (legacy ? {} : undefined), "Weekly review");
  const notes = new Set<string>();
  const areas = new Map<string, string>();

  function addArea(name: string): string {
    const key = name.trim().toLowerCase();
    const existing = areas.get(key);
    if (existing !== undefined) {
      if (existing !== name) notes.add("Equivalent area names were combined.");
      return existing;
    }
    areas.set(key, name);
    return name;
  }

  for (const entry of list(root.areas ?? (legacy ? [] : undefined), "Areas")) {
    addArea(text(entry, "Area name", true));
  }
  if (areas.size === 0) DEFAULT_AREAS.forEach(addArea);

  function area(value: unknown): string {
    const name = text(value, "Record area", true);
    if (!areas.has(name.trim().toLowerCase())) notes.add("Missing area labels were added.");
    return addArea(name);
  }

  function link(value: unknown, ids: Set<string>, label: string): string | null {
    if (value === undefined || value === null) return null;
    const id = text(value, `${label} link`, true);
    if (ids.has(id)) return id;
    notes.add(`Some ${label.toLowerCase()} links point to missing records. Those records will be imported without the link.`);
    return null;
  }

  const projects = rows(root.projects, "Projects", (row, id) => ({
    id,
    name: text(row.name, "Project name", true),
    description: text(row.description, "Project description"),
    area: area(row.area),
    status: status(row.status, ["active", "paused", "maintain", "archived"], "Project"),
    progress: 0,
  }));
  const projectIds = new Set(projects.map(({ id }) => id));
  const goals = rows(root.goals ?? (legacy ? [] : undefined), "Goals", (row, id) => ({
    id,
    title: text(row.title, "Goal title", true),
    note: text(row.note, "Goal note"),
    area: area(row.area),
    status: status(row.status ?? (legacy ? "active" : undefined), ["active", "reached", "released"], "Goal"),
    projectId: link(row.projectId, projectIds, "Project"),
    progress: 0,
  }));
  const goalIds = new Set(goals.map(({ id }) => id));
  const tasks = rows(root.tasks ?? (legacy ? [] : undefined), "Tasks", (row, id) => {
    const dueDate = row.dueDate ?? null;
    const estimateMinutes = row.estimateMinutes ?? null;
    const timeSpentMinutes = row.timeSpentMinutes ?? null;
    const scheduledFor = row.scheduledFor ?? null;
    const automation = readTaskAutomation(row.automation);
    if (dueDate !== null && !isDateKey(dueDate)) throw new Error("A task has an invalid due date.");
    if (estimateMinutes !== null && !isEstimateMinutes(estimateMinutes)) throw new Error("A task has an invalid time estimate.");
    if (timeSpentMinutes !== null && !isEstimateMinutes(timeSpentMinutes)) throw new Error("A task has invalid time spent.");
    if (scheduledFor !== null && !isScheduledTime(scheduledFor)) throw new Error("A task has an invalid scheduled date or time.");

    return {
      id,
      title: text(row.title, "Task title", true),
      area: area(row.area),
      projectId: link(row.projectId, projectIds, "Project"),
      goalId: link(row.goalId, goalIds, "Goal"),
      done: bool(row.done, "Task completion"),
      today: bool(row.today, "Today selection"),
      order: integer(row.order, "Task order"),
      completedAt: row.completedAt == null ? null : timestamp(row.completedAt, "Task completion"),
      dueDate,
      estimateMinutes,
      ...(timeSpentMinutes === null ? {} : { timeSpentMinutes }),
      scheduledFor,
      ...(automation ? { automation } : {}),
    };
  });
  const ideas = rows(root.ideas, "Ideas", (row, id) => ({
    id,
    title: text(row.title, "Idea title", true),
    description: text(row.description, "Idea description"),
    area: area(row.area),
    status: status(row.status, ["quarantined", "reviewing", "archived"], "Idea"),
    capturedAt: timestamp(row.capturedAt, "Idea capture"),
  }));
  const quarantineDays = integer(user.quarantineDays ?? (legacy ? 14 : undefined), "Quarantine days");
  if (quarantineDays < 0) throw new Error("Quarantine days cannot be negative.");
  const capacity = user.capacity == null ? null : object(user.capacity, "Daily capacity");
  const capacityDay = capacity?.day;
  const capacityMinutes = capacity?.minutes;
  if (capacity && (!isDateKey(capacityDay) || typeof capacityMinutes !== "number"
    || !Number.isInteger(capacityMinutes) || capacityMinutes < 0 || capacityMinutes > 1440)) {
    throw new Error("Daily capacity is invalid.");
  }

  const hiddenAreas = new Set<string>();
  for (const entry of list(root.hiddenAreas ?? [], "Hidden workspaces")) {
    const name = text(entry, "Workspace name", true);
    const canonical = areas.get(name.trim().toLowerCase());
    if (canonical) hiddenAreas.add(canonical);
  }

  const career = withCareerTaskLinks(readCareer(root.career), tasks);
  const portfolio = withPortfolioLinks(readPortfolio(root.portfolio), projects, tasks);
  return {
    state: withLinkedProgress({
      user: {
        name: text(user.name ?? (legacy ? "" : undefined), "Display name"),
        quarantineDays,
        onboarded: bool(user.onboarded ?? (legacy ? true : undefined), "Welcome status"),
        dayKey: dayKey(user.dayKey ?? (legacy ? "" : undefined)),
        ...(capacity && isDateKey(capacityDay) && typeof capacityMinutes === "number"
          ? { capacity: { day: capacityDay, minutes: capacityMinutes } } : {}),
      },
      tasks,
      projects,
      goals,
      ideas,
      career,
      portfolio,
      milestones: withMilestoneLinks(readMilestones(root.milestones), { career, portfolio, projects, tasks }),
      fitness: withFitnessLinks(readFitness(root.fitness), tasks),
      nutrition: readNutrition(root.nutrition),
      faith: withFaithTaskLinks(readFaith(root.faith), tasks),
      personal: withPersonalTaskLinks(readPersonal(root.personal), tasks),
      reviewHistory: readReviewHistory(root.reviewHistory),
      reviewReminders: readReviewReminders(root.reviewReminders),
      areas: [...areas.values()],
      hiddenAreas: [...areas.values()].filter((name) => hiddenAreas.has(name)),
      review: {
        clearedInbox: bool(review.clearedInbox ?? (legacy ? false : undefined), "Idea inbox review"),
        choseTomorrow: bool(review.choseTomorrow ?? (legacy ? false : undefined), "Tomorrow review"),
        archivedOne: bool(review.archivedOne ?? (legacy ? false : undefined), "Archive review"),
      },
    }),
    notes: [...notes],
  };
}

function currentTasks(tasks: Task[], day: string, today: string, notes: string[]): Task[] {
  if (day !== today) {
    if (tasks.some((task) => task.today)) {
      notes.push("Today selections without today's date will return to Up next if unfinished.");
    }
    return tasks.map((task) => task.today ? { ...task, today: false } : task);
  }
  const overflow = new Set(tasks.filter((task) => task.today && !task.done)
    .sort((a, b) => a.order - b.order).slice(3).map(({ id }) => id));
  if (overflow.size === 0) return tasks;
  notes.push("Unfinished steps after Today’s first three will move to Up next.");
  return tasks.map((task) => overflow.has(task.id) ? { ...task, today: false } : task);
}

export function forToday(preview: ImportPreview, now: Date): ImportPreview {
  const today = localDateKey(now);
  const { state } = preview;
  const notes = [...preview.notes];
  const tasks = currentTasks(state.tasks, state.user.dayKey, today, notes);
  const reviewHistory = recordUnfinishedPriorities(state, today);
  return { state: { ...state, tasks, reviewHistory, user: { ...state.user, dayKey: today } }, notes };
}

export function readLegacySnapshot(raw: string): ImportPreview {
  return parseSnapshot(json(raw), true);
}

export function encodeBackup(state: AppState): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, state });
}

export function readBackup(raw: string): ImportPreview {
  const backup = object(json(raw), "Limiqo backup");
  if (backup.format !== FORMAT || backup.version !== VERSION) {
    throw new Error("Choose a Limiqo backup in a supported version.");
  }
  return parseSnapshot(backup.state);
}

export function mergeImport(current: AppState, incoming: ImportPreview, now: Date): ImportPreview {
  const device = forToday({ state: current, notes: [] }, now);
  const imported = forToday(incoming, now);
  const merge = <T extends { id: string }>(primary: T[], secondary: T[]): T[] => {
    const ids = new Set(primary.map(({ id }) => id));
    return [...primary, ...secondary.filter(({ id }) => !ids.has(id))];
  };
  const first = device.state;
  const second = imported.state;
  const personalTasks = new Set(first.personal.items.map(({ taskId }) => taskId));
  const commitmentTasks = new Set(first.faith.commitments.map(({ taskId }) => taskId));
  const bookedTasks = new Set(first.fitness.bookings.map(({ taskId }) => taskId));
  const loggedTasks = new Set(first.fitness.workouts.map(({ taskId }) => taskId));
  const importedPlans = new Map(second.career.studyPlans.map((plan) => [plan.id, plan]));
  const deviceAreaKeys = new Set(first.areas.map((area) => area.trim().toLowerCase()));
  const combined = parseSnapshot({
    user: first.user,
    review: first.review,
    reviewReminders: first.reviewReminders,
    reviewHistory: mergeReviewHistory(first.reviewHistory, second.reviewHistory),
    areas: [...first.areas, ...second.areas],
    hiddenAreas: [
      ...first.hiddenAreas,
      ...second.hiddenAreas.filter((area) => !deviceAreaKeys.has(area.trim().toLowerCase())),
    ],
    projects: merge(first.projects, second.projects),
    goals: merge(first.goals, second.goals),
    tasks: merge(first.tasks, second.tasks),
    ideas: merge(first.ideas, second.ideas),
    milestones: merge(first.milestones, second.milestones),
    personal: {
      items: [...first.personal.items, ...second.personal.items.filter(({ taskId }) => !personalTasks.has(taskId))],
      notes: merge(first.personal.notes, second.personal.notes),
    },
    faith: {
      readingPlans: merge(first.faith.readingPlans, second.faith.readingPlans),
      prayers: merge(first.faith.prayers, second.faith.prayers),
      studies: merge(first.faith.studies, second.faith.studies),
      commitments: [...first.faith.commitments, ...second.faith.commitments.filter(({ taskId }) => !commitmentTasks.has(taskId))],
    },
    nutrition: {
      targets: first.nutrition.targets,
      meals: merge(first.nutrition.meals, second.nutrition.meals),
      groceryChecks: [...first.nutrition.groceryChecks, ...second.nutrition.groceryChecks],
    },
    fitness: {
      routines: merge(first.fitness.routines, second.fitness.routines),
      workouts: merge(first.fitness.workouts, second.fitness.workouts.filter((workout) =>
        !workout.taskId || !loggedTasks.has(workout.taskId))),
      weighIns: merge(first.fitness.weighIns, second.fitness.weighIns),
      bookings: [...first.fitness.bookings, ...second.fitness.bookings.filter(({ taskId }) => !bookedTasks.has(taskId))],
    },
    portfolio: { ...first.portfolio, entries: merge(first.portfolio.entries, second.portfolio.entries) },
    career: {
      objectives: merge(first.career.objectives, second.career.objectives),
      certifications: merge(first.career.certifications, second.career.certifications),
      jobApplications: merge(first.career.jobApplications, second.career.jobApplications),
      studyPlans: merge(first.career.studyPlans.map((plan) => ({
        ...plan, sessions: merge(plan.sessions, importedPlans.get(plan.id)?.sessions ?? []),
      })), second.career.studyPlans),
    },
  });
  return forToday({
    state: combined.state,
    notes: [...new Set([...device.notes, ...imported.notes, ...combined.notes])],
  }, now);
}
