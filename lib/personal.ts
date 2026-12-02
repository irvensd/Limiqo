export const personalKinds = [
  { value: "appointment", title: "Appointment" },
  { value: "important-date", title: "Important date" },
  { value: "follow-up", title: "Relationship follow-up" },
  { value: "responsibility", title: "Responsibility" },
  { value: "routine", title: "Routine" },
] as const;

export type PersonalKind = (typeof personalKinds)[number]["value"];
export type PersonalItem = { taskId: string; kind: PersonalKind; person: string; details: string };
export type PersonalNote = { id: string; title: string; body: string };
export type Personal = { items: PersonalItem[]; notes: PersonalNote[] };

export function emptyPersonal(): Personal {
  return { items: [], notes: [] };
}

export function personalNeedsDate(kind: PersonalKind) {
  return kind === "appointment" || kind === "important-date" || kind === "routine";
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Personal record.");
  return value as Record<string, unknown>;
}

function readPersonalItem(value: unknown): PersonalItem {
  const row = record(value);
  const kind = personalKinds.find(({ value }) => value === row.kind)?.value;
  if (!kind || typeof row.taskId !== "string" || !row.taskId.trim() ||
    typeof row.person !== "string" || typeof row.details !== "string") throw new Error("Invalid Personal item.");
  return { taskId: row.taskId.trim(), kind, person: row.person.trim(), details: row.details.trim() };
}

function readPersonalNote(value: unknown): PersonalNote {
  const row = record(value);
  if (typeof row.id !== "string" || !row.id.trim() || typeof row.title !== "string" || !row.title.trim() ||
    typeof row.body !== "string") throw new Error("Invalid Personal note.");
  return { id: row.id.trim(), title: row.title.trim(), body: row.body.trim() };
}

export function readPersonal(value: unknown): Personal {
  if (value === undefined) return emptyPersonal();
  const row = record(value);
  if (!Array.isArray(row.items) || !Array.isArray(row.notes)) throw new Error("Invalid Personal lists.");
  const items = row.items.map(readPersonalItem);
  const notes = row.notes.map(readPersonalNote);
  if (new Set(items.map(({ taskId }) => taskId)).size !== items.length ||
    new Set(notes.map(({ id }) => id)).size !== notes.length) throw new Error("Duplicate Personal record.");
  return { items, notes };
}

export function withPersonalTaskLinks(personal: Personal, tasks: readonly { id: string }[]): Personal {
  if (!personal.items.length) return personal;
  const ids = new Set(tasks.map(({ id }) => id));
  const items = personal.items.filter(({ taskId }) => ids.has(taskId));
  return items.length === personal.items.length ? personal : { ...personal, items };
}
