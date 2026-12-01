import { weekDates } from "./schedule";
import { isDateKey } from "./task-timing";

export const weightUnits = [{ value: "lb", title: "lb" }, { value: "kg", title: "kg" }] as const;
export type WeightUnit = (typeof weightUnits)[number]["value"];
export type Routine = { id: string; name: string; exercises: string[]; weeklyGoal: number; plannedMinutes: number };
export type WorkoutSet = { exercise: string; reps: number; weight: number | null };
export type Workout = { id: string; routineId: string | null; routineName: string; date: string; unit: WeightUnit; sets: WorkoutSet[]; taskId: string | null };
export type WeighIn = { id: string; date: string; weight: number; unit: WeightUnit };
export type FitnessBooking = { routineId: string; taskId: string };
export type Fitness = { routines: Routine[]; workouts: Workout[]; weighIns: WeighIn[]; bookings: FitnessBooking[] };

export function emptyFitness(): Fitness {
  return { routines: [], workouts: [], weighIns: [], bookings: [] };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Fitness record.");
  return value as Record<string, unknown>;
}

function title(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 160) throw new Error("Enter " + label + ".");
  return value.trim();
}

function rows<T>(value: unknown, read: (input: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid Fitness list.");
  return value.map(read);
}

function unique<T>(items: T[], key: (item: T) => string): T[] {
  if (new Set(items.map(key)).size !== items.length) throw new Error("Duplicate Fitness record.");
  return items;
}

function date(value: unknown): string {
  if (!isDateKey(value)) throw new Error("Enter a date in YYYY-MM-DD format.");
  return value;
}

function unit(value: unknown): WeightUnit {
  if (value !== "lb" && value !== "kg") throw new Error("Choose lb or kg.");
  return value;
}

function weight(value: unknown, allowZero = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error("Enter a valid weight.");
  }
  return value;
}

function optionalId(value: unknown): string | null {
  return value === null ? null : title(value, "a record ID");
}

export function readRoutine(value: unknown): Routine {
  const row = record(value);
  const exercises = rows(row.exercises, (item) => title(item, "an exercise name"));
  if (!exercises.length || exercises.length > 50) throw new Error("Add between 1 and 50 exercises.");
  const { weeklyGoal, plannedMinutes } = row;
  if (typeof weeklyGoal !== "number" || !Number.isInteger(weeklyGoal) || weeklyGoal < 1 || weeklyGoal > 7) {
    throw new Error("Set a weekly goal from 1 to 7 workouts.");
  }
  if (typeof plannedMinutes !== "number" || !Number.isInteger(plannedMinutes) || plannedMinutes < 1 || plannedMinutes > 1440) {
    throw new Error("Enter a planned duration from 1 to 1,440 minutes.");
  }
  return { id: title(row.id, "a routine ID"), name: title(row.name, "a routine name"), exercises, weeklyGoal, plannedMinutes };
}

export function readWorkout(value: unknown): Workout {
  const row = record(value);
  const sets = rows(row.sets, (value): WorkoutSet => {
    const set = record(value);
    const { reps } = set;
    if (typeof reps !== "number" || !Number.isInteger(reps) || reps < 1 || reps > 999) throw new Error("Enter 1 to 999 reps for each set.");
    return { exercise: title(set.exercise, "an exercise name"), reps, weight: set.weight === null ? null : weight(set.weight, true) };
  });
  if (!sets.length || sets.length > 200) throw new Error("Log between 1 and 200 sets.");
  return {
    id: title(row.id, "a workout ID"), routineId: optionalId(row.routineId), routineName: title(row.routineName, "a workout name"),
    date: date(row.date), unit: unit(row.unit), sets, taskId: optionalId(row.taskId),
  };
}

export function readWeighIn(value: unknown): WeighIn {
  const row = record(value);
  return { id: title(row.id, "a weigh-in ID"), date: date(row.date), weight: weight(row.weight), unit: unit(row.unit) };
}

export function readFitness(value: unknown): Fitness {
  if (value === undefined) return emptyFitness();
  const row = record(value);
  const workouts = unique(rows(row.workouts, readWorkout), ({ id }) => id);
  unique(workouts.filter(({ taskId }) => taskId !== null), ({ taskId }) => taskId!);
  return {
    routines: unique(rows(row.routines, readRoutine), ({ id }) => id),
    workouts,
    weighIns: unique(rows(row.weighIns, readWeighIn), ({ id }) => id),
    bookings: unique(rows(row.bookings, (value) => {
      const link = record(value);
      return { routineId: title(link.routineId, "a routine ID"), taskId: title(link.taskId, "a task ID") };
    }), ({ taskId }) => taskId),
  };
}

export function withFitnessLinks(fitness: Fitness, tasks: readonly { id: string }[]): Fitness {
  if (!fitness.bookings.length && !fitness.workouts.some(({ routineId, taskId }) => routineId || taskId)) return fitness;
  const taskIds = new Set(tasks.map(({ id }) => id));
  const routines = new Set(fitness.routines.map(({ id }) => id));
  const bookings = fitness.bookings.filter(({ routineId, taskId }) => routines.has(routineId) && taskIds.has(taskId));
  const workouts = fitness.workouts.map((workout) => {
    const routineId = workout.routineId && routines.has(workout.routineId) ? workout.routineId : null;
    const taskId = workout.taskId && taskIds.has(workout.taskId) ? workout.taskId : null;
    return workout.routineId === routineId && workout.taskId === taskId ? workout : { ...workout, routineId, taskId };
  });
  return bookings.length === fitness.bookings.length && workouts.every((item, index) => item === fitness.workouts[index])
    ? fitness : { ...fitness, bookings, workouts };
}

export function workoutsThisWeek(fitness: Fitness, routineId: string, today: string): number {
  const days = new Set(weekDates(today));
  return fitness.workouts.filter((item) => item.routineId === routineId && days.has(item.date)).length;
}
