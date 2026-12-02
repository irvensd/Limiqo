import type { AppState, Task } from "./data";
import { localDateKey } from "./helpers";
import { shiftCalendarDay } from "./schedule";

export type AnalyticsPeriod = 7 | 30;

type PlannedDay = { day: string; kind: "Scheduled" | "Due" };
type MissedCommitment = PlannedDay & { task: Task };

export function taskCompletionDay(task: Task, now: Date) {
  const timestamp = task.done && task.completedAt ? new Date(task.completedAt) : null;
  return timestamp && timestamp <= now ? localDateKey(timestamp) : null;
}

export function taskPlannedDays(task: Task) {
  const days: PlannedDay[] = [];
  if (task.scheduledFor) days.push({ day: task.scheduledFor.slice(0, 10), kind: "Scheduled" });
  if (task.dueDate) days.push({ day: task.dueDate, kind: "Due" });
  return days.sort((a, b) => a.day.localeCompare(b.day));
}

export function buildReviewAnalytics(state: AppState, now: Date, days: AnalyticsPeriod) {
  const today = localDateKey(now);
  const start = shiftCalendarDay(today, 1 - days);
  const inRange = (day: string) => day >= start && day <= today;
  const completed: { task: Task; day: string }[] = [];
  const completions = new Map<string, number>();
  const missed: MissedCommitment[] = [];
  const repeats = { onTime: 0, late: 0, open: 0 };
  const areaTime = new Map<string, { area: string; taskMinutes: number; studyMinutes: number; estimatedMinutes: number }>();
  const goalCounts = new Map(state.goals.map(({ id }) => [id, { total: 0, done: 0, recent: 0 }]));

  function areaRecord(area: string) {
    const existing = areaTime.get(area);
    if (existing) return existing;
    const record = { area, taskMinutes: 0, studyMinutes: 0, estimatedMinutes: 0 };
    areaTime.set(area, record);
    return record;
  }

  for (const task of state.tasks) {
    const finishedDay = taskCompletionDay(task, now);
    const finishedInRange = Boolean(finishedDay && inRange(finishedDay));
    if (finishedDay && finishedInRange) {
      completed.push({ task, day: finishedDay });
      completions.set(finishedDay, (completions.get(finishedDay) ?? 0) + 1);
      if (task.timeSpentMinutes) areaRecord(task.area).taskMinutes += task.timeSpentMinutes;
      else if (task.estimateMinutes) areaRecord(task.area).estimatedMinutes += task.estimateMinutes;
    }
    const counts = task.goalId ? goalCounts.get(task.goalId) : undefined;
    if (counts) {
      counts.total += 1;
      if (task.done) counts.done += 1;
      if (finishedInRange) counts.recent += 1;
    }

    // Older completed records may lack a timestamp. Their timing is unknown.
    if (task.done && !finishedDay) continue;
    const planned = taskPlannedDays(task);

    const missedDay = planned.find(({ day }) => inRange(day) && day < (finishedDay ?? today));
    if (missedDay) missed.push({ task, ...missedDay });

    const expected = planned[0]?.day;
    if (expected && inRange(expected) && (task.automation?.repeat || task.automation?.nextId)) {
      if (finishedDay) {
        if (finishedDay <= expected) repeats.onTime += 1;
        else repeats.late += 1;
      } else if (expected < today) repeats.open += 1;
    }
  }

  const learning = state.areas.find((area) => area.toLowerCase() === "learning") ?? "Learning";
  for (const plan of state.career.studyPlans) {
    for (const session of plan.sessions) {
      if (inRange(session.date)) areaRecord(learning).studyMinutes += session.minutes;
    }
  }

  const workouts = new Map<string, number>();
  for (const workout of state.fitness.workouts) {
    if (workout.routineId && inRange(workout.date)) {
      workouts.set(workout.routineId, (workouts.get(workout.routineId) ?? 0) + 1);
    }
  }

  const trend = [];
  const interval = days === 7 ? 1 : 7;
  for (let offset = 0; offset < days;) {
    const size = offset === 0 ? days % interval || interval : interval;
    const from = shiftCalendarDay(start, offset);
    const through = shiftCalendarDay(from, size - 1);
    let count = 0;
    for (let day = 0; day < size; day += 1) count += completions.get(shiftCalendarDay(from, day)) ?? 0;
    trend.push({ from, through, count });
    offset += size;
  }

  return {
    start, today, trend, repeats,
    completed: completed.sort((a, b) => b.day.localeCompare(a.day) || a.task.title.localeCompare(b.task.title)),
    missed: missed.sort((a, b) => b.day.localeCompare(a.day) || a.task.title.localeCompare(b.task.title)),
    areaTime: [...areaTime.values()].sort((a, b) => a.area.localeCompare(b.area)),
    workouts: state.fitness.routines.map((routine) => ({ routine, count: workouts.get(routine.id) ?? 0 })),
    goals: state.goals.map((goal) => ({ goal, ...goalCounts.get(goal.id)! })),
  };
}
