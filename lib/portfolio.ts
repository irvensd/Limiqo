import type { Project, ProjectStatus, Task } from "./data";

export const portfolioKinds = [{ value: "venture", title: "Venture" }, { value: "product", title: "Software product" }] as const;
export const portfolioStatuses = [
  { value: "active", title: "Active" }, { value: "maintain", title: "Maintenance" },
  { value: "paused", title: "Paused" }, { value: "archived", title: "Archived" },
] as const;

export type PortfolioEntry = {
  id: string;
  title: string;
  kind: (typeof portfolioKinds)[number]["value"];
  status: ProjectStatus;
  weeklyMinutes: number;
  maintenance: string;
  projectIds: string[];
  taskIds: string[];
};
export type PortfolioLimits = { weeklyMinutes: number | null; commitments: number | null };
export type Portfolio = { entries: PortfolioEntry[]; limits: PortfolioLimits };

export const minutesPerWeek = 7 * 24 * 60;

export function emptyPortfolio(): Portfolio {
  return { entries: [], limits: { weeklyMinutes: null, commitments: null } };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid portfolio data.");
  return value as Record<string, unknown>;
}

function name(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 160) throw new Error("Enter a name for this venture or product.");
  return value.trim();
}

function ids(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((id) => typeof id === "string" && id.trim())) throw new Error("Invalid portfolio links.");
  return [...new Set(value)];
}

function wholeNumber(value: unknown, maximum: number, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new Error(label + " must be a whole number from 0 to " + maximum.toLocaleString("en-US") + ".");
  }
  return value;
}

export function readPortfolioEntry(row: Record<string, unknown>, id: string): PortfolioEntry {
  const kind = portfolioKinds.find(({ value }) => value === row.kind)?.value;
  const status = portfolioStatuses.find(({ value }) => value === row.status)?.value;
  if (!kind || !status) throw new Error("Choose a portfolio type and status.");
  if (typeof row.maintenance !== "string" || row.maintenance.length > 1200) throw new Error("Maintenance notes can be up to 1,200 characters.");
  return {
    id, title: name(row.title), kind, status, maintenance: row.maintenance.trim(),
    weeklyMinutes: wholeNumber(row.weeklyMinutes, minutesPerWeek, "Weekly allocation"),
    projectIds: ids(row.projectIds), taskIds: ids(row.taskIds),
  };
}

export function readPortfolioLimits(value: unknown): PortfolioLimits {
  const limits = record(value);
  return {
    weeklyMinutes: limits.weeklyMinutes === null ? null : wholeNumber(limits.weeklyMinutes, minutesPerWeek, "Weekly limit"),
    commitments: limits.commitments === null ? null : wholeNumber(limits.commitments, Number.MAX_SAFE_INTEGER, "Commitment limit"),
  };
}

export function readPortfolio(value: unknown): Portfolio {
  if (value === undefined) return emptyPortfolio();
  const portfolio = record(value);
  if (!Array.isArray(portfolio.entries)) throw new Error("Invalid portfolio entries.");
  const seen = new Set<string>();
  const entries = portfolio.entries.map((value) => {
    const row = record(value);
    const id = name(row.id);
    if (seen.has(id)) throw new Error("Duplicate portfolio entry.");
    seen.add(id);
    return readPortfolioEntry(row, id);
  });
  return { entries, limits: readPortfolioLimits(portfolio.limits) };
}

export function portfolioUsage(entries: PortfolioEntry[]) {
  let weeklyMinutes = 0;
  let commitments = 0;
  for (const entry of entries) {
    if (entry.status !== "active" && entry.status !== "maintain") continue;
    weeklyMinutes += entry.weeklyMinutes;
    commitments += 1;
  }
  return { weeklyMinutes, commitments };
}

export function portfolioCapacityIssue(portfolio: Portfolio, nextEntry: PortfolioEntry): string | null {
  const before = portfolioUsage(portfolio.entries);
  const after = portfolioUsage([...portfolio.entries.filter(({ id }) => id !== nextEntry.id), nextEntry]);
  if (portfolio.limits.weeklyMinutes !== null && after.weeklyMinutes > portfolio.limits.weeklyMinutes && after.weeklyMinutes > before.weeklyMinutes) {
    return "This would exceed your weekly portfolio time limit.";
  }
  if (portfolio.limits.commitments !== null && after.commitments > portfolio.limits.commitments && after.commitments > before.commitments) {
    return "This would exceed your concurrent commitment limit.";
  }
  return null;
}

export function withPortfolioLinks(portfolio: Portfolio, projects: Pick<Project, "id">[], tasks: Pick<Task, "id">[]): Portfolio {
  if (!portfolio.entries.some((entry) => entry.projectIds.length || entry.taskIds.length)) return portfolio;
  const projectIds = new Set(projects.map(({ id }) => id));
  const taskIds = new Set(tasks.map(({ id }) => id));
  const entries = portfolio.entries.map((entry) => {
    const projects = entry.projectIds.filter((id) => projectIds.has(id));
    const tasks = entry.taskIds.filter((id) => taskIds.has(id));
    return projects.length === entry.projectIds.length && tasks.length === entry.taskIds.length
      ? entry : { ...entry, projectIds: projects, taskIds: tasks };
  });
  return entries.some((entry, index) => entry !== portfolio.entries[index]) ? { ...portfolio, entries } : portfolio;
}
