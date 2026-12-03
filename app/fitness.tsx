import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import FitnessEditor, { type FitnessEdit } from "@/components/fitness/FitnessEditor";
import ProgressBar from "@/components/ProgressBar";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import { SectionLabel } from "@/components/Type";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { workoutsThisWeek, type Routine } from "@/lib/fitness";
import { localDateKey, uid } from "@/lib/helpers";
import { formatCalendarDay, formatScheduleTime, shiftCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";

const views = [
  { value: "routines", title: "Routines" }, { value: "history", title: "Workout history" }, { value: "weight", title: "Body weight" },
] as const;
type ViewName = (typeof views)[number]["value"];

function dayLabel(day: string) {
  return formatCalendarDay(day, { month: "short", day: "numeric", year: "numeric" });
}

export default function FitnessScreen() {
  const { state, dispatch, now } = useStore();
  const [view, setView] = useState<ViewName>("routines");
  const [editor, setEditor] = useState<FitnessEdit | null>(null);
  const [booking, setBooking] = useState<{ routine: Routine; task: Task } | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const fitness = state.fitness;
  const today = localDateKey(now);
  const recentStart = shiftCalendarDay(today, -27);
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const logged = new Set(fitness.workouts.map(({ taskId }) => taskId));
  const schedules = fitness.bookings.flatMap(({ routineId, taskId }) => {
    const task = tasks.get(taskId);
    const routine = fitness.routines.find(({ id }) => id === routineId);
    return task?.scheduledFor && !task.done && routine && !logged.has(taskId)
      ? [{ task, routine, scheduledFor: task.scheduledFor }] : [];
  }).sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));

  const nextWorkout = schedules.find(({ scheduledFor }) => new Date(scheduledFor) >= now);
  const workout = nextWorkout ?? schedules.at(-1);
  const action = view === "history"
    ? { label: "Log workout", onPress: () => setEditor({ type: "workout" }) }
    : view === "weight"
      ? { label: "Log body weight", onPress: () => setEditor({ type: "weight" }) }
      : { label: "Add routine", onPress: () => setEditor({ type: "routine" }) };

  function schedule(routine: Routine) {
    const area = state.areas.find((name) => name.toLowerCase() === "fitness") ?? "Fitness";
    setBooking({ routine, task: { id: uid("t"), title: "Workout · " + routine.name, area, estimateMinutes: routine.plannedMinutes,
      projectId: null, goalId: null, done: false, today: false, order: 0 } });
  }

  return (
    <>
      <LifeToolPage title="Fitness" action={action} attention={workout ? {
        title: nextWorkout ? "Next workout" : "Workout to log",
        detail: workout.routine.name + " · " + dayLabel(workout.scheduledFor.slice(0, 10)) + " at " + formatScheduleTime(workout.scheduledFor),
        link: { label: "View scheduled workout", href: { pathname: "/(tabs)/plan/calendar",
          params: { day: workout.scheduledFor.slice(0, 10), area: workout.task.area } } },
      } : {
        title: "Next workout",
        detail: fitness.routines.length ? "Schedule a routine to see your next workout here." : "Add a routine to plan your first workout.",
      }}>
        <View style={styles.list}>
          <FilterChoices label="Fitness sections" choices={views} value={view} onChange={setView} />
          {view === "routines" ? (
            <>
              {!fitness.routines.length ? <Text style={styles.detail}>Add a routine with the exercises you want to repeat, then schedule or log a workout.</Text> : null}
              {schedules.length ? (
                <View style={styles.list}>
                  <SectionLabel>Scheduled workouts</SectionLabel>
                  {schedules.map(({ task, routine, scheduledFor }) => {
                    const date = scheduledFor.slice(0, 10);
                    return (
                      <View key={task.id} style={styles.card}>
                        <Text style={styles.heading}>{routine.name}</Text>
                        <Text style={styles.detail}>{dayLabel(date)} · {formatScheduleTime(scheduledFor)}</Text>
                        <View style={styles.actions}>
                          <ActionChip label="Log scheduled workout" onPress={() => setEditor({ type: "workout", routine, taskId: task.id, date: date <= today ? date : today })} />
                          <Link href={{ pathname: "/(tabs)/plan/calendar", params: { day: date, area: task.area } }} asChild>
                            <Pressable style={styles.linkButton}><Text style={styles.link}>View in Calendar</Text></Pressable>
                          </Link>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
              {fitness.routines.map((routine) => {
                const weekly = workoutsThisWeek(fitness, routine.id, today);
                const recentDays = new Set(fitness.workouts.filter((item) => item.routineId === routine.id
                  && item.date >= recentStart && item.date <= today).map(({ date }) => date)).size;
                return (
                  <View key={routine.id} style={styles.card}>
                    <Pressable style={styles.row} accessibilityRole="button" accessibilityLabel={"Edit routine " + routine.name}
                      onPress={() => setEditor({ type: "routine", routine })}>
                      <Text style={styles.heading}>{routine.name}</Text><PencilSimple size={16} color={colors.mutedForeground} />
                    </Pressable>
                    <Text style={styles.detail}>{routine.exercises.join(" · ")} · {routine.plannedMinutes} min planned</Text>
                    <Text style={styles.value}>{weekly} of {routine.weeklyGoal} workouts this week</Text>
                    <ProgressBar value={weekly / routine.weeklyGoal * 100} />
                    <Text style={styles.detail}>{recentDays} workout {recentDays === 1 ? "day" : "days"} in the past 4 weeks</Text>
                    <View style={styles.actions}>
                      <ActionChip label="Schedule workout" onPress={() => schedule(routine)} />
                      <ActionChip label="Log workout" onPress={() => setEditor({ type: "workout", routine })} />
                    </View>
                  </View>
                );
              })}
            </>
          ) : view === "history" ? (
            <>
              <SectionLabel>Recent workouts</SectionLabel>
              {!fitness.workouts.length ? <Text style={styles.detail}>Your logged workouts will appear here.</Text> : null}
              {[...fitness.workouts].reverse().sort((a, b) => b.date.localeCompare(a.date)).map((workout) => (
                <Pressable key={workout.id} style={styles.card} accessibilityRole="button" accessibilityLabel={"Edit workout " + workout.routineName + " on " + workout.date}
                  onPress={() => setEditor({ type: "workout", workout })}>
                  <View style={styles.row}><Text style={styles.heading}>{workout.routineName}</Text><PencilSimple size={16} color={colors.mutedForeground} /></View>
                  <Text style={styles.detail}>{dayLabel(workout.date)} · {workout.sets.length} {workout.sets.length === 1 ? "set" : "sets"}</Text>
                  {workout.sets.map((set, index) => (
                    <Text key={index} style={styles.value}>{set.exercise} · {set.reps} reps{set.weight === null ? "" : " · " + set.weight + " " + workout.unit}</Text>
                  ))}
                </Pressable>
              ))}
            </>
          ) : (
            <>
              <SectionLabel>Body-weight history</SectionLabel>
              {!fitness.weighIns.length ? <Text style={styles.detail}>Log a weigh-in to start your history.</Text> : null}
              {[...fitness.weighIns].reverse().sort((a, b) => b.date.localeCompare(a.date)).map((weighIn) => (
                <Pressable key={weighIn.id} style={styles.card} accessibilityRole="button" accessibilityLabel={"Edit weigh-in on " + weighIn.date}
                  onPress={() => setEditor({ type: "weight", weighIn })}>
                  <View style={styles.row}>
                    <Text style={styles.heading}>{weighIn.weight} {weighIn.unit}</Text>
                    <Text style={styles.detail}>{dayLabel(weighIn.date)}</Text>
                  </View>
                </Pressable>
              ))}
            </>
          )}
        </View>
      </LifeToolPage>
      {editor ? <FitnessEditor editor={editor} today={today} onClose={() => setEditor(null)} onSave={() => {
        if (editor.type === "workout") setView("history");
        setEditor(null);
      }} /> : null}
      {booking ? <ScheduleTaskSheet day={today} available={[]} task={booking.task} heading="Schedule workout"
        onClose={() => setBooking(null)} onSave={() => setBooking(null)} onCreate={(scheduledFor, planning) => dispatch({
          type: "schedule-routine", id: booking.routine.id, taskId: booking.task.id, scheduledFor, planning,
        })} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, marginTop: 12 },
  card: { padding: 16, gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  linkButton: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
