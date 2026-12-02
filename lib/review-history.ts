import type { AppState, Task } from "./data";
import { localDateKey } from "./helpers";
import { taskCompletionDay, taskPlannedDays } from "./review-analytics";
import { shiftCalendarDay, weekDates } from "./schedule";
import { isDateKey } from "./task-timing";

export type ReviewKind = "daily" | "weekly";
export type ReviewTask = { taskId: string; title: string; area: string };
export type ReviewActivity = ReviewTask & { day: string };
export type SavedReview = {
  kind: ReviewKind;
  start: string;
  savedAt: string;
  completed: ReviewActivity[];
  slipped: ReviewActivity[];
  carryForward: ReviewTask[];
  note: string;
};
type Rollover = { day: string; tasks: ReviewTask[] };

export type ReviewHistory = { saved: SavedReview[]; rollovers: Rollover[] };

export const reviewNoteLimit = 2000;

export function emptyReviewHistory(): ReviewHistory {
  return { saved: [], rollovers: [] };
}

export function reviewStart(kind: ReviewKind, day: string) {
  return kind === "daily" ? day : weekDates(day)[0];
}

export function reviewEnd(kind: ReviewKind, start: string) {
  return kind === "daily" ? start : shiftCalendarDay(start, 6);
}

export function reviewKey(review: Pick<SavedReview, "kind" | "start">) {
  return review.kind + "/" + review.start;
}

function reviewTask({ id, title, area }: Task): ReviewTask {
  return { taskId: id, title, area };
}

export function recordUnfinishedPriorities(state: AppState, nextDay: string): ReviewHistory {
  const day = state.user.dayKey;
  const history = state.reviewHistory;
  if (!isDateKey(day) || day >= nextDay) return history;
  const tasks = state.tasks.filter((task) => task.today && !task.done).map(reviewTask);
  if (!tasks.length) return history;
  const previous = history.rollovers.find((entry) => entry.day === day);
  const byTask = new Map(previous?.tasks.map((task) => [task.taskId, task]));
  for (const task of tasks) byTask.set(task.taskId, task);
  const rollover = { day, tasks: [...byTask.values()] };
  return { ...history, rollovers: [...history.rollovers.filter((entry) => entry.day !== day), rollover] };
}

export function buildReviewDraft(state: AppState, now: Date, kind: ReviewKind, start: string) {
  const today = localDateKey(now);
  const end = reviewEnd(kind, start);
  const through = end < today ? end : today;
  const inPeriod = (day: string) => day >= start && day <= through;
  const completed: ReviewActivity[] = [];
  const slipped = new Map<string, ReviewActivity>();
  const carry = new Map<string, ReviewTask & { fromEarlierReview: boolean }>();
  const open = new Map(state.tasks.filter((task) => !task.done).map((task) => [task.id, task]));
  const saved = state.reviewHistory.saved.find((review) => review.kind === kind && review.start === start);

  function addSlip(task: ReviewActivity) {
    const previous = slipped.get(task.taskId);
    if (!previous || task.day < previous.day) slipped.set(task.taskId, task);
  }

  function addCarry(taskId: string, fromEarlierReview = false) {
    const task = open.get(taskId);
    if (task) carry.set(taskId, { ...reviewTask(task), fromEarlierReview: fromEarlierReview || Boolean(carry.get(taskId)?.fromEarlierReview) });
  }

  for (const { day, tasks } of state.reviewHistory.rollovers) {
    if (!inPeriod(day)) continue;
    for (const task of tasks) {
      addSlip({ ...task, day });
      addCarry(task.taskId);
    }
  }

  for (const task of state.tasks) {
    const finished = taskCompletionDay(task, now);
    const planned = taskPlannedDays(task);
    if (finished && inPeriod(finished)) completed.push({ ...reviewTask(task), day: finished });
    if (!task.done || finished) {
      const missed = planned.find(({ day }) => inPeriod(day) && day < (finished ?? today));
      if (missed) addSlip({ ...reviewTask(task), day: missed.day });
    }
    if (planned.some(({ day }) => inPeriod(day)) || (task.today && inPeriod(today))) addCarry(task.id);
  }

  // Keep the latest saved choices from each review cadence until the user reviews again.
  const earlier = new Map<ReviewKind, SavedReview>();
  for (const review of state.reviewHistory.saved) {
    if (review.start >= start || review.start <= (earlier.get(review.kind)?.start ?? "")) continue;
    earlier.set(review.kind, review);
  }
  for (const review of earlier.values()) {
    for (const task of review.carryForward) addCarry(task.taskId, true);
  }
  for (const task of saved?.carryForward ?? []) addCarry(task.taskId);

  const byDay = (a: ReviewActivity, b: ReviewActivity) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title);
  return {
    completed: completed.sort(byDay),
    slipped: [...slipped.values()].sort(byDay),
    carry: [...carry.values()].sort((a, b) => Number(b.fromEarlierReview) - Number(a.fromEarlierReview) || a.title.localeCompare(b.title)),
    saved,
  };
}

export function saveReview(
  state: AppState, now: Date, kind: ReviewKind, start: string, carryTaskIds: string[], note: string,
): AppState {
  if ((kind !== "daily" && kind !== "weekly") || !isDateKey(start) || start > localDateKey(now) ||
    reviewStart(kind, start) !== start || note.length > reviewNoteLimit) return state;
  const draft = buildReviewDraft(state, now, kind, start);
  const chosen = new Set(carryTaskIds);
  const carryForward = draft.carry.filter(({ taskId }) => chosen.has(taskId))
    .map(({ taskId, title, area }) => ({ taskId, title, area }));
  const review: SavedReview = {
    kind, start, savedAt: now.toISOString(),
    completed: draft.completed, slipped: draft.slipped, carryForward, note: note.trim(),
  };
  const history = state.reviewHistory;
  return {
    ...state,
    reviewHistory: { ...history, saved: [...history.saved.filter((item) => reviewKey(item) !== reviewKey(review)), review] },
  };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Review history record.");
  return value as Record<string, unknown>;
}

function readList<T>(value: unknown, read: (row: unknown) => T, key: (row: T) => string): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid Review history list.");
  const items = value.map(read);
  if (new Set(items.map(key)).size !== items.length) throw new Error("Duplicate Review history entries.");
  return items;
}

function readTask(value: unknown): ReviewTask {
  const { taskId, title, area } = record(value);
  if (typeof taskId !== "string" || !taskId.trim() || typeof title !== "string" || !title.trim() ||
    typeof area !== "string" || !area.trim()) throw new Error("Invalid Review task.");
  return { taskId, title, area };
}

function readSavedReview(value: unknown): SavedReview {
  const { kind, start, savedAt, completed, slipped, carryForward, note } = record(value);
  if ((kind !== "daily" && kind !== "weekly") || !isDateKey(start) || reviewStart(kind, start) !== start ||
    typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt)) ||
    typeof note !== "string" || note.length > reviewNoteLimit) throw new Error("Invalid saved review.");
  const end = reviewEnd(kind, start);
  const readActivity = (entry: unknown): ReviewActivity => {
    const { day } = record(entry);
    if (!isDateKey(day) || day < start || day > end) throw new Error("Invalid review activity date.");
    return { ...readTask(entry), day };
  };
  return {
    kind, start, savedAt, note,
    completed: readList(completed, readActivity, ({ taskId }) => taskId),
    slipped: readList(slipped, readActivity, ({ taskId }) => taskId),
    carryForward: readList(carryForward, readTask, ({ taskId }) => taskId),
  };
}

export function readReviewHistory(value: unknown): ReviewHistory {
  if (value === undefined) return emptyReviewHistory();
  const { saved, rollovers } = record(value);
  return {
    saved: readList(saved, readSavedReview, reviewKey),
    rollovers: readList(rollovers, (entry) => {
      const { day, tasks } = record(entry);
      if (!isDateKey(day)) throw new Error("Invalid review rollover date.");
      return { day, tasks: readList(tasks, readTask, ({ taskId }) => taskId) };
    }, ({ day }) => day),
  };
}

export function mergeReviewHistory(current: ReviewHistory, incoming: ReviewHistory): ReviewHistory {
  const saved = new Set(current.saved.map(reviewKey));
  const rollovers = new Set(current.rollovers.map(({ day }) => day));
  return {
    saved: [...current.saved, ...incoming.saved.filter((review) => !saved.has(reviewKey(review)))],
    rollovers: [...current.rollovers, ...incoming.rollovers.filter(({ day }) => !rollovers.has(day))],
  };
}
