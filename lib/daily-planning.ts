import type { AppState, Task } from "./data";
import { localDateKey, openTodayCount } from "./helpers";
import { scheduleBlock, shiftCalendarDay } from "./schedule";

export function buildDailyPlan(state: AppState, now: Date) {
  const day = localDateKey(now);
  const capacity = state.user.capacity?.day === day ? state.user.capacity.minutes : null;
  const startOfDay = Date.parse(day) / 60000;
  const endOfDay = startOfDay + 1440;
  const blocks: { start: number; end: number }[] = [];
  let priorities = 0;
  let unknownCommitments = 0;
  for (const task of state.tasks) {
    const completedToday = task.done && task.completedAt && localDateKey(new Date(task.completedAt)) === day;
    if (task.done && !completedToday) continue;
    const block = scheduleBlock(task.scheduledFor, task.estimateMinutes);
    if (block && block.start < endOfDay && startOfDay < block.end) {
      blocks.push({ start: Math.max(startOfDay, block.start), end: Math.min(endOfDay, block.end) });
    } else if ((task.today || completedToday) && task.estimateMinutes) {
      priorities += task.estimateMinutes;
    } else if (!task.estimateMinutes && (task.today || task.scheduledFor?.slice(0, 10) === day)) {
      unknownCommitments += 1;
    }
  }
  let scheduled = 0;
  let coveredUntil = startOfDay;
  for (const block of blocks.sort((a, b) => a.start - b.start)) {
    scheduled += Math.max(0, block.end - Math.max(block.start, coveredUntil));
    coveredUntil = Math.max(coveredUntil, block.end);
  }

  const remaining = capacity === null ? null : Math.max(0, capacity - scheduled - priorities);
  let suggestionBudget = remaining;
  const openSlots = Math.max(0, 3 - openTodayCount(state.tasks));
  const soon = shiftCalendarDay(day, 7);
  const activeGoals = new Set(state.goals.filter((goal) => goal.status === "active").map((goal) => goal.id));
  const candidates: { task: Task; rank: number; reason: string }[] = [];
  let unestimated = 0;
  for (const task of state.tasks) {
    if (task.today || task.done || (task.scheduledFor && task.scheduledFor.slice(0, 10) >= day)) continue;
    if (remaining !== null && !task.estimateMinutes) {
      unestimated += 1;
      continue;
    }
    if (task.dueDate && task.dueDate < day) candidates.push({ task, rank: 0, reason: "Past its due date" });
    else if (task.dueDate === day) candidates.push({ task, rank: 1, reason: "Due today" });
    else if (task.scheduledFor) candidates.push({ task, rank: 2, reason: "Scheduled for an earlier day" });
    else if (task.dueDate && task.dueDate <= soon) candidates.push({ task, rank: 3, reason: "Due within a week" });
    else if (task.goalId && activeGoals.has(task.goalId)) candidates.push({ task, rank: 4, reason: "Moves an active goal forward" });
    else if (remaining !== null) candidates.push({ task, rank: 5, reason: "Fits the time left" });
  }
  candidates.sort((a, b) => a.rank - b.rank || (a.task.dueDate ?? "9999").localeCompare(b.task.dueDate ?? "9999")
    || (a.task.estimateMinutes ?? Number.MAX_SAFE_INTEGER) - (b.task.estimateMinutes ?? Number.MAX_SAFE_INTEGER)
    || a.task.order - b.task.order || a.task.id.localeCompare(b.task.id));
  const suggestions = [];
  for (const candidate of candidates) {
    if (suggestions.length === openSlots) break;
    const estimate = candidate.task.estimateMinutes ?? 0;
    if (suggestionBudget !== null && estimate > suggestionBudget) continue;
    suggestions.push(candidate);
    if (suggestionBudget !== null) suggestionBudget -= estimate;
  }
  return { capacity, scheduled, priorities, remaining, unknownCommitments, suggestions, unestimated };
}
