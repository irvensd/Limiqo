import type { AppState, Task } from "./data";
import { isDateKey } from "./task-timing";

export const milestoneScopes = [
  { value: "career", title: "Career portfolio" },
  { value: "certification", title: "Certification" },
  { value: "objective", title: "Career objective" },
  { value: "portfolio", title: "Venture or product" },
  { value: "project", title: "Project" },
] as const;
export type MilestoneKind = (typeof milestoneScopes)[number]["value"];
export type MilestoneScope = { kind: "career" } | { kind: Exclude<MilestoneKind, "career">; id: string };
export type Milestone = {
  id: string;
  title: string;
  targetDate: string;
  scope: MilestoneScope | null;
  taskIds: string[];
  markedComplete: boolean;
};

type Sources = Pick<AppState, "career" | "portfolio" | "projects"> & { tasks: Pick<Task, "id">[] };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid milestone record.");
  return value as Record<string, unknown>;
}

function identifier(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid milestone link.");
  return value;
}

export function readMilestone(value: unknown): Milestone {
  const row = record(value);
  const id = identifier(row.id);
  if (typeof row.title !== "string" || !row.title.trim() || row.title.length > 160) throw new Error("Enter a milestone name.");
  if (!isDateKey(row.targetDate)) throw new Error("Enter a target date in YYYY-MM-DD format.");
  if (!Array.isArray(row.taskIds) || typeof row.markedComplete !== "boolean") throw new Error("Invalid milestone progress.");
  const taskIds = [...new Set(row.taskIds.map(identifier))];
  let scope: MilestoneScope | null = null;
  if (row.scope !== null) {
    const source = record(row.scope);
    const kind = milestoneScopes.find(({ value }) => value === source.kind)?.value;
    if (!kind) throw new Error("Choose a milestone category.");
    scope = kind === "career" ? { kind } : { kind, id: identifier(source.id) };
  }
  return { id, title: row.title.trim(), targetDate: row.targetDate, scope, taskIds, markedComplete: taskIds.length === 0 && row.markedComplete };
}

export function readMilestones(value: unknown): Milestone[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("Invalid milestone list.");
  const seen = new Set<string>();
  return value.map((item) => {
    const milestone = readMilestone(item);
    if (seen.has(milestone.id)) throw new Error("Duplicate milestone ID.");
    seen.add(milestone.id);
    return milestone;
  });
}

export function milestoneOwners(state: Omit<Sources, "tasks">) {
  return {
    certification: state.career.certifications.map(({ id, name }) => ({ id, title: name })),
    objective: state.career.objectives.map(({ id, title }) => ({ id, title })),
    portfolio: state.portfolio.entries.map(({ id, title }) => ({ id, title })),
    project: state.projects.map(({ id, name }) => ({ id, title: name })),
  };
}

export function sameMilestoneScope(a: MilestoneScope | null, b: MilestoneScope | null): boolean {
  if (!a || !b) return a === b;
  if (a.kind === "career" || b.kind === "career") return a.kind === b.kind;
  return a.kind === b.kind && a.id === b.id;
}

export function withMilestoneLinks(milestones: Milestone[], state: Sources): Milestone[] {
  if (!milestones.length) return milestones;
  const owners = milestoneOwners(state);
  const ids = new Set(state.tasks.map(({ id }) => id));
  const cleaned = milestones.map((item) => {
    const { scope } = item;
    const owner = scope && scope.kind !== "career" ? scope : null;
    const validScope = owner && !owners[owner.kind].some(({ id }) => id === owner.id) ? null : scope;
    const taskIds = item.taskIds.filter((id) => ids.has(id));
    return validScope === scope && taskIds.length === item.taskIds.length ? item : { ...item, scope: validScope, taskIds };
  });
  return cleaned.some((item, index) => item !== milestones[index]) ? cleaned : milestones;
}

export function milestoneProgress(item: Milestone, tasks: ReadonlyMap<string, Task>) {
  const linked = item.taskIds.map((id) => tasks.get(id)).filter((task): task is Task => Boolean(task));
  const finished = linked.filter(({ done }) => done).length;
  const complete = item.taskIds.length ? finished === item.taskIds.length : item.markedComplete;
  return { linked, finished, complete };
}

export function groupMilestones(milestones: Milestone[], tasks: ReadonlyMap<string, Task>, today: string) {
  const groups = {
    overdue: [] as Milestone[],
    upcoming: [] as Milestone[],
    completed: [] as Milestone[],
  };
  for (const item of [...milestones].sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.title.localeCompare(b.title))) {
    if (milestoneProgress(item, tasks).complete) groups.completed.push(item);
    else if (item.targetDate < today) groups.overdue.push(item);
    else groups.upcoming.push(item);
  }
  groups.completed.reverse();
  return groups;
}
