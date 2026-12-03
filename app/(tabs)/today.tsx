import { useState } from "react";
import { CaretRight, Plus } from "phosphor-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import ActionChip from "@/components/ActionChip";
import DailyPlanningCard from "@/components/DailyPlanningCard";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import ScreenHead from "@/components/ScreenHead";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import TodaySlotSheet from "@/components/TodaySlotSheet";
import TodayTask from "@/components/TodayTask";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { SectionLabel, Subtitle, Title } from "@/components/Type";
import useFloatingTabMetrics from "@/components/useFloatingTabMetrics";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { buildDailyPlan } from "@/lib/daily-planning";
import { completeTaskHaptic, undoTaskHaptic } from "@/lib/haptics";
import { formatLongDate, localDateKey, openTodayCount, todayIsFull } from "@/lib/helpers";
import { shiftCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { taskReminders } from "@/lib/task-automation";

export default function TodayScreen() {
  const { clearance } = useFloatingTabMetrics();
  const router = useRouter();
  const { state, dispatch, now } = useStore();
  const { say } = useUI();
  const [capture, setCapture] = useState<"new" | Task | null>(null);
  const [choosingPriority, setChoosingPriority] = useState(false);
  const [slot, setSlot] = useState<Task | null>(null);
  const [swapFor, setSwapFor] = useState<Task | null>(null);
  const today = [...state.tasks.filter((task) => task.today)].sort((a, b) => a.order - b.order);
  const done = today.filter((task) => task.done).length;
  const nextPriorityId = today.find((task) => !task.done)?.id;
  const openCount = openTodayCount(state.tasks);
  const slotsLeft = Math.max(0, 3 - openCount);
  const todayFull = todayIsFull(state.tasks);
  const plan = buildDailyPlan(state, now);
  const suggestions = plan.suggestions.slice(0, 2);
  const suggested = new Set(suggestions.map(({ task }) => task.id));
  const tomorrow = shiftCalendarDay(localDateKey(now), 1);
  const reminders = taskReminders(state.tasks)
    .filter(({ at }) => at >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime())
    .slice(0, 3);
  const dayPrefix = `${localDateKey(now)}T`;
  const scheduledForToday = (task: Task) => task.scheduledFor?.startsWith(dayPrefix) ? task.scheduledFor : undefined;
  const scheduled: { task: Task; scheduledFor: string }[] = [];
  const waiting: Task[] = [];
  const pending = state.tasks.filter((task) => !task.today && !task.done).sort((a, b) => a.order - b.order);
  for (const task of pending) {
    const scheduledFor = scheduledForToday(task);
    if (scheduledFor) scheduled.push({ task, scheduledFor });
    else if (!suggested.has(task.id)) waiting.push(task);
  }
  scheduled.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.task.order - b.task.order);
  const completedCaptures = state.tasks.filter((task) => task.done && !task.today && !task.projectId && !task.goalId);

  function addToToday(task: Task) {
    if (todayFull) {
      setSwapFor(task);
      return;
    }
    dispatch({ type: "bring-task-to-today", id: task.id });
  }

  function waitingRow(task: Task, scheduledFor?: string, reason?: string) {
    const fromGoal = state.goals.find((goal) => goal.id === task.goalId);
    const fromProject = state.projects.find((project) => project.id === task.projectId);
    const featured = Boolean(scheduledFor || reason);
    return (
      <View key={task.id} style={featured ? styles.scheduledRow : styles.nextItem}>
        <View style={featured ? styles.scheduledTask : undefined}>
          <Text style={styles.nextTitle}>{task.title}</Text>
          {reason ? (
            <Text style={styles.meta}>{reason}{task.estimateMinutes ? ` · ${task.estimateMinutes} min` : ""}</Text>
          ) : <TaskTimingSummary task={task} scheduledFor={scheduledFor} />}
          {fromGoal ? (
            <Pressable onPress={() => router.push("/(tabs)/plan/goals")} hitSlop={6}>
              <Text style={styles.from}>From goal · {fromGoal.title}</Text>
            </Pressable>
          ) : fromProject ? (
            <Pressable onPress={() => router.push(`/project/${fromProject.id}`)} hitSlop={6}>
              <Text style={styles.from}>From project · {fromProject.name}</Text>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`} onPress={() => setCapture(task)}>
              <Text style={styles.from}>Edit task</Text>
            </Pressable>
          )}
        </View>
        {featured ? (
          <ActionChip tone="primary" label={todayFull ? "Swap onto Today" : "Add to Today"} onPress={() => addToToday(task)} />
        ) : (
          <Pressable accessibilityRole="button" onPress={() => addToToday(task)} hitSlop={8}>
            <Text style={styles.addToday}>{todayFull ? "Swap onto Today" : "Add to Today"}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        <ScreenHead kicker="Limiqo" />
        <Title>Today</Title>
        <Subtitle>{formatLongDate(now)}</Subtitle>
        <View style={styles.planCard}>
          <View style={styles.planHeader}>
            <Text accessibilityRole="header" style={styles.priorityHeading}>Today’s priorities</Text>
            {today.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Quick capture"
                onPress={() => setCapture("new")} style={styles.quickCapture}>
                <Plus size={16} color={colors.primary} />
                <Text style={styles.quickLabel}>Quick capture</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.progressRow}>
            {today.length > 0 ? <Text style={styles.progress}>{done} of {today.length} complete</Text> : null}
            <Text style={styles.capacity}>{slotsLeft} {slotsLeft === 1 ? "slot" : "slots"} open</Text>
          </View>
          <View style={styles.capacityTrack} accessible={false}>
            {[0, 1, 2].map((slot) => (
              <View key={slot} style={[styles.capacitySegment, slot < openCount && styles.capacityFilled]} />
            ))}
          </View>
          {today.length === 0 ? (
            <View style={styles.emptyPriorities}>
              <Text style={styles.doneTitle}>Nothing on Today yet.</Text>
              <Text style={styles.meta}>Choose up to three priorities for today.</Text>
              <PrimaryButton
                label={pending.length ? "Choose a priority" : state.tasks.length ? "Add a task" : "Add your first task"}
                showPlus={!pending.length}
                onPress={() => pending.length ? setChoosingPriority(true) : setCapture("new")}
              />
            </View>
          ) : today.map((task) => (
            <TodayTask
              key={task.id}
              task={task}
              next={task.id === nextPriorityId}
              scheduledFor={scheduledForToday(task)}
              goalTitle={state.goals.find((goal) => goal.id === task.goalId)?.title}
              projectTitle={state.projects.find((project) => project.id === task.projectId)?.name}
              onOpenSlot={() => setSlot(task)}
              onOpenGoal={() => router.push("/(tabs)/plan/goals")}
              onOpenProject={() => {
                if (task.projectId) router.push(`/project/${task.projectId}`);
              }}
              onToggle={async () => {
                if (!await dispatch({ type: "toggle-task", id: task.id })) return;
                if (task.done) {
                  undoTaskHaptic();
                  if (todayFull) say("Today is full. Task reopened in Up next.");
                } else {
                  completeTaskHaptic(done === today.length - 1);
                }
              }}
            />
          ))}
        </View>

        {scheduled.length > 0 ? (
          <View style={styles.scheduledBlock}>
            <SectionLabel>Scheduled today</SectionLabel>
            {scheduled.map(({ task, scheduledFor }) => waitingRow(task, scheduledFor))}
          </View>
        ) : null}
        {suggestions.length > 0 ? (
          <View style={[styles.scheduledBlock, styles.scheduledGap]}>
            <SectionLabel>Suggested priorities</SectionLabel>
            {suggestions.map(({ task, reason }) =>
              waitingRow(task, undefined, reason === "Due within a week" && task.dueDate === tomorrow ? "Due tomorrow" : reason))}
          </View>
        ) : null}
        <DailyPlanningCard plan={plan} />
        {reminders.length > 0 ? (
          <View style={[styles.scheduledBlock, styles.scheduledGap]}>
            <SectionLabel>Reminders</SectionLabel>
            {reminders.map(({ id, title, label, at }) => (
              <View key={id}>
                <Text style={styles.nextTitle}>{title}</Text>
                <Text style={styles.meta}>
                  {label} · {new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {waiting.length > 0 ? (
          <View style={styles.nextBlock}>
            <View style={styles.queueHeader}>
              <SectionLabel>Up next</SectionLabel>
              <Text style={styles.meta}>{waiting.length} waiting</Text>
            </View>
            {waiting.map((task) => waitingRow(task))}
          </View>
        ) : null}
        {completedCaptures.length > 0 ? (
          <View style={styles.nextBlock}>
            <SectionLabel>Completed tasks</SectionLabel>
            {completedCaptures.map((task) => (
              <View key={task.id} style={styles.completedItem}>
                <Text style={styles.nextTitle}>{task.title}</Text>
                <TaskTimingSummary task={task} />
                <View style={styles.emptyLinks}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Reopen ${task.title}`}
                    onPress={() => dispatch({ type: "toggle-task", id: task.id })}>
                    <Text style={styles.addToday}>Reopen</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`}
                    onPress={() => setCapture(task)}>
                    <Text style={styles.addToday}>Edit task</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {choosingPriority ? (
        <FormModal open title="Today" heading="Choose a priority" onClose={() => setChoosingPriority(false)}>
          {pending.map((task) => (
            <Pressable key={task.id} accessibilityRole="button" accessibilityLabel={`Add ${task.title} to Today`}
              style={styles.chooseRow} onPress={async () => {
                if (await dispatch({ type: "bring-task-to-today", id: task.id })) setChoosingPriority(false);
              }}>
              <View style={styles.chooseTask}>
                <Text style={styles.nextTitle}>{task.title}</Text>
                <TaskTimingSummary task={task} scheduledFor={scheduledForToday(task)} />
                <Text style={styles.meta}>{task.area}</Text>
              </View>
              <CaretRight size={16} color={colors.mutedForeground} />
            </Pressable>
          ))}
          <View style={styles.chooseActions}>
            <ActionChip label="Cancel" onPress={() => setChoosingPriority(false)} />
          </View>
        </FormModal>
      ) : null}
      {capture ? (
        <QuickCaptureSheet task={capture === "new" ? undefined : capture} onClose={() => setCapture(null)} />
      ) : null}
      {slot ? <TodaySlotSheet key={slot.id} task={slot} onClose={() => setSlot(null)} /> : null}
      <SwapTodaySheet
        open={Boolean(swapFor)}
        incomingTitle={swapFor?.title ?? ""}
        onClose={() => setSwapFor(null)}
        onChoose={async (outId) => {
          if (!swapFor || !await dispatch({ type: "swap-today-task", outId, inId: swapFor.id })) return;
          setSwapFor(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { alignSelf: "center", width: "100%", maxWidth: 720, paddingHorizontal: 24, paddingTop: 20 },
  planCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 14, borderRadius: 20, marginTop: 20, marginBottom: 22, gap: 10 },
  planHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 },
  priorityHeading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 19 },
  quickCapture: { minHeight: 44, paddingHorizontal: 10, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.secondary },
  quickLabel: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 13 },
  progressRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 },
  progress: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14 },
  capacity: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 12 },
  capacityTrack: { flexDirection: "row", gap: 6 },
  capacitySegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  capacityFilled: { backgroundColor: colors.primary },
  meta: { color: colors.mutedForeground, fontSize: 13, lineHeight: 19, fontFamily: fonts.regular },
  emptyPriorities: { gap: 8, paddingTop: 10, paddingBottom: 4, alignItems: "flex-start" },
  doneTitle: { color: colors.foreground, fontSize: 17, fontFamily: fonts.semibold },
  emptyLinks: { flexDirection: "row", gap: 20, marginTop: 4 },
  nextBlock: { marginTop: 26 },
  chooseRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chooseTask: { flex: 1, gap: 4 },
  chooseActions: { alignItems: "flex-end", marginTop: 12 },
  scheduledBlock: { gap: 10 },
  scheduledGap: { marginTop: 20 },
  scheduledRow: {
    padding: 14,
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  scheduledTask: { flex: 1, minWidth: 135, gap: 3 },
  queueHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingBottom: 12,
    marginBottom: 16,
  },
  nextItem: {
    paddingBottom: 16,
    marginBottom: 4,
  },
  completedItem: { marginTop: 16 },
  nextTitle: {
    color: colors.foreground,
    fontSize: 15,
    fontFamily: fonts.regular,
  },
  from: {
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.medium,
    marginTop: 6,
  },
  addToday: {
    color: colors.mutedForeground,
    fontSize: 13,
    fontFamily: fonts.regular,
    marginTop: 10,
  },
});
