import type { AppState, Task } from "./data";
import { localDateKey } from "./helpers";
import { buildReviewAnalytics, taskCompletionDay, taskPlannedDays } from "./review-analytics";
import { formatCalendarDay, shiftCalendarDay } from "./schedule";

type RecommendationAction =
  | { kind: "schedule"; task: Task }
  | { kind: "edit"; task: Task }
  | { kind: "goals"; area: string };

type Recommendation = {
  id: string;
  title: string;
  reason: string;
  suggestion: string;
  action: RecommendationAction;
};

const routineThreshold = 3;
const rolloverThreshold = 2;
const goalQuietDays = 14;
const windowLength = 7;

function repeatSeries(state: AppState, bookings: Map<string, string>) {
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const previous = new Map<string, string>();
  for (const task of state.tasks) {
    const nextId = task.automation?.nextId;
    if (nextId && tasks.has(nextId)) previous.set(nextId, task.id);
  }
  const roots = new Map<string, string>();

  return (task: Task): string | undefined => {
    const routineId = bookings.get(task.id);
    if (routineId) return "fitness/" + routineId;
    if (!task.automation?.repeat && !task.automation?.nextId && !previous.has(task.id)) return;
    const seen = new Set<string>();
    let id = task.id;
    let parent = previous.get(id);
    while (parent && !seen.has(id) && !roots.has(id)) {
      seen.add(id);
      id = parent;
      parent = previous.get(id);
    }
    const root = roots.get(id) ?? id;
    for (const member of seen) roots.set(member, root);
    return "repeat/" + root;
  };
}

export function buildReviewRecommendations(state: AppState, now: Date): Recommendation[] {
  const { start, today, missed } = buildReviewAnalytics(state, now, windowLength);
  const open = state.tasks.filter((task) => !task.done);
  const bookings = new Map(state.fitness.bookings.map(({ taskId, routineId }) => [taskId, routineId]));
  const seriesFor = repeatSeries(state, bookings);
  const occurrenceCounts = new Map<string, { count: number; mostRecent: Task }>();
  for (const { task } of missed) {
    const key = seriesFor(task);
    if (!key) continue;
    const existing = occurrenceCounts.get(key);
    occurrenceCounts.set(key, { count: (existing?.count ?? 0) + 1, mostRecent: existing?.mostRecent ?? task });
  }

  const routineCandidates = open.flatMap((task) => {
    if (!task.automation?.repeat && !bookings.has(task.id)) return [];
    const key = seriesFor(task);
    const stats = key && occurrenceCounts.get(key);
    if (!key || !stats || stats.count < routineThreshold) return [];
    const upcoming = task.scheduledFor && task.scheduledFor.slice(0, 10) >= today;
    const previousTime = stats.mostRecent.scheduledFor?.slice(11);
    if (upcoming && task.scheduledFor?.slice(11) !== previousTime) return [];
    return [{ key, task, count: stats.count, nextDay: taskPlannedDays(task)[0]?.day ?? today }];
  }).sort((a, b) => b.count - a.count || a.nextDay.localeCompare(b.nextDay) || a.task.id.localeCompare(b.task.id));

  const recommendations: Recommendation[] = [];
  const shownSeries = new Set<string>();
  for (const { key, task, count } of routineCandidates) {
    if (shownSeries.has(key)) continue;
    shownSeries.add(key);
    recommendations.push({
      id: key, title: task.title,
      reason: `${count} occurrences of this routine slipped in the last 7 days.`,
      suggestion: "Try scheduling the next occurrence for a different time.",
      action: { kind: "schedule", task },
    });
    if (shownSeries.size === 2) break;
  }

  const rolloverCount = new Map<string, number>();
  for (const { day, tasks } of state.reviewHistory.rollovers) {
    if (day < start || day >= today) continue;
    for (const { taskId } of tasks) rolloverCount.set(taskId, (rolloverCount.get(taskId) ?? 0) + 1);
  }
  const otherOpen = open.filter((task) => !shownSeries.has(seriesFor(task) ?? ""));
  const carried = otherOpen.flatMap((task) => {
    const count = rolloverCount.get(task.id) ?? 0;
    return count >= rolloverThreshold ? [{ task, count }] : [];
  }).sort((a, b) => b.count - a.count || a.task.order - b.task.order || a.task.id.localeCompare(b.task.id))[0];
  if (carried) {
    recommendations.push({
      id: "rollover/" + carried.task.id, title: carried.task.title,
      reason: `This priority stayed unfinished on ${carried.count} days in the last 7 days.`,
      suggestion: "Break it into a smaller step you can finish in one sitting.",
      action: { kind: "edit", task: carried.task },
    });
  }

  const overdue = otherOpen.flatMap((task) => {
    if (task.id === carried?.task.id) return [];
    const past = taskPlannedDays(task).find(({ day }) => day < today);
    return past ? [{ task, ...past }] : [];
  }).sort((a, b) => a.day.localeCompare(b.day) || a.task.id.localeCompare(b.task.id))[0];
  if (overdue) {
    const day = formatCalendarDay(overdue.day, { month: "short", day: "numeric", year: "numeric" });
    const scheduled = overdue.kind === "Scheduled";
    recommendations.push({
      id: "overdue/" + overdue.task.id, title: overdue.task.title,
      reason: `This task is still open. It was ${scheduled ? "scheduled for" : "due on"} ${day}.`,
      suggestion: scheduled ? "Pick another time if it still needs to be done." : "Review the deadline and decide when you can finish it.",
      action: { kind: scheduled ? "schedule" : "edit", task: overdue.task },
    });
  }

  const goalActivity = new Map<string, { open: number; hasUpcoming: boolean; latest: string }>();
  for (const task of state.tasks) {
    if (!task.goalId) continue;
    const activity = goalActivity.get(task.goalId) ?? { open: 0, hasUpcoming: false, latest: "" };
    if (task.done) {
      const finished = taskCompletionDay(task, now);
      if (finished && finished > activity.latest) activity.latest = finished;
    } else {
      activity.open += 1;
      if (task.today || (task.scheduledFor && task.scheduledFor.slice(0, 10) >= today)) activity.hasUpcoming = true;
    }
    goalActivity.set(task.goalId, activity);
  }
  const quietSince = shiftCalendarDay(today, -goalQuietDays);
  const goals = state.goals.filter(({ status }) => status === "active").flatMap((goal) => {
    const activity = goalActivity.get(goal.id);
    if (!activity?.open) return [{ goal, lastProgress: "" }];
    return activity.latest && activity.latest <= quietSince && !activity.hasUpcoming
      ? [{ goal, lastProgress: activity.latest }] : [];
  }).sort((a, b) => a.lastProgress.localeCompare(b.lastProgress) || a.goal.id.localeCompare(b.goal.id));

  for (const { goal, lastProgress } of goals.slice(0, 2)) {
    const day = lastProgress ? formatCalendarDay(lastProgress, { month: "short", day: "numeric", year: "numeric" }) : null;
    recommendations.push({
      id: "goal/" + goal.id, title: goal.title,
      reason: day ? `No steps were completed in the last ${goalQuietDays} days. The last recorded completion was ${day}.` : "This active goal has no unfinished steps.",
      suggestion: day ? "Choose one unfinished step to move the goal forward." : "Add a next step, or mark the goal reached if you’ve finished it.",
      action: { kind: "goals", area: goal.area },
    });
  }
  return recommendations;
}
