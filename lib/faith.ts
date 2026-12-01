import { isDateKey } from "./task-timing";

export const faithStudyKinds = [
  { value: "scripture", title: "Scripture study" }, { value: "apologetics", title: "Apologetics practice" },
] as const;
export const faithCommitmentKinds = [
  { value: "sermon", title: "Sermon preparation" },
  { value: "ministry", title: "Ministry responsibility" },
  { value: "preaching", title: "Preaching commitment" },
] as const;

export type ReadingPassage = { id: string; reference: string; done: boolean };
export type ReadingPlan = { id: string; title: string; passages: ReadingPassage[] };
export type Prayer = { id: string; title: string; notes: string; lastPrayedOn: string | null; answered: boolean };
export type FaithStudy = { id: string; title: string; kind: (typeof faithStudyKinds)[number]["value"]; date: string; reference: string; notes: string };
export type FaithCommitment = { taskId: string; kind: (typeof faithCommitmentKinds)[number]["value"] };
export type Faith = { readingPlans: ReadingPlan[]; prayers: Prayer[]; studies: FaithStudy[]; commitments: FaithCommitment[] };

export function emptyFaith(): Faith {
  return { readingPlans: [], prayers: [], studies: [], commitments: [] };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Faith record.");
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string, maximum = 160, required = true): string {
  if (typeof value !== "string" || (required && !value.trim()) || value.length > maximum) {
    throw new Error(required ? "Enter " + label + "." : label + " can be up to " + maximum + " characters.");
  }
  return value.trim();
}

function rows<T>(value: unknown, read: (item: unknown) => T, key: (item: T) => string): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid Faith list.");
  const items = value.map(read);
  if (new Set(items.map(key)).size !== items.length) throw new Error("Duplicate Faith record.");
  return items;
}

export function readReadingPlan(value: unknown): ReadingPlan {
  const row = record(value);
  const passages = rows(row.passages, (entry): ReadingPassage => {
    const item = record(entry);
    if (typeof item.done !== "boolean") throw new Error("Invalid reading progress.");
    return { id: text(item.id, "a passage ID"), reference: text(item.reference, "a passage reference"), done: item.done };
  }, ({ id }) => id);
  if (!passages.length) throw new Error("Add at least one passage to the reading plan.");
  return { id: text(row.id, "a plan ID"), title: text(row.title, "a reading plan name"), passages };
}

export function readPrayer(value: unknown): Prayer {
  const row = record(value);
  const { lastPrayedOn, answered } = row;
  if ((lastPrayedOn !== null && !isDateKey(lastPrayedOn)) || typeof answered !== "boolean") throw new Error("Invalid prayer activity.");
  return { id: text(row.id, "a prayer ID"), title: text(row.title, "a prayer request"),
    notes: text(row.notes, "Prayer notes", 6000, false), answered, lastPrayedOn };
}

export function readFaithStudy(value: unknown): FaithStudy {
  const row = record(value);
  const kind = faithStudyKinds.find(({ value }) => value === row.kind)?.value;
  if (!kind) throw new Error("Choose scripture study or apologetics practice.");
  if (!isDateKey(row.date)) throw new Error("Enter a study date in YYYY-MM-DD format.");
  return { id: text(row.id, "a study ID"), title: text(row.title, "a study topic"), kind, date: row.date,
    reference: text(row.reference, "The reference", 160, false), notes: text(row.notes, "Study notes", 6000, false) };
}

export function readFaith(value: unknown): Faith {
  if (value === undefined) return emptyFaith();
  const row = record(value);
  return {
    readingPlans: rows(row.readingPlans, readReadingPlan, ({ id }) => id),
    prayers: rows(row.prayers, readPrayer, ({ id }) => id),
    studies: rows(row.studies, readFaithStudy, ({ id }) => id),
    commitments: rows(row.commitments, (entry) => {
      const item = record(entry);
      const kind = faithCommitmentKinds.find(({ value }) => value === item.kind)?.value;
      if (!kind) throw new Error("Invalid ministry commitment type.");
      return { kind, taskId: text(item.taskId, "a commitment task ID") };
    }, ({ taskId }) => taskId),
  };
}

export function withFaithTaskLinks(faith: Faith, tasks: readonly { id: string }[]): Faith {
  if (!faith.commitments.length) return faith;
  const ids = new Set(tasks.map(({ id }) => id));
  const commitments = faith.commitments.filter(({ taskId }) => ids.has(taskId));
  return commitments.length === faith.commitments.length ? faith : { ...faith, commitments };
}
