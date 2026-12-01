import { useState } from "react";
import { SunDim } from "phosphor-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import ActionChip from "@/components/ActionChip";
import DailyPlanningCard from "@/components/DailyPlanningCard";
import PrimaryButton from "@/components/PrimaryButton";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import ScreenHead from "@/components/ScreenHead";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import TodaySlotSheet from "@/components/TodaySlotSheet";
import TodayTask from "@/components/TodayTask";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { SectionLabel, Subtitle, Title } from "@/components/Type";
import { colors, floatingTab, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { buildDailyPlan } from "@/lib/daily-planning";
import { completeTaskHaptic, undoTaskHaptic } from "@/lib/haptics";
import { formatLongDate, greeting, localDateKey, openTodayCount, todayIsFull } from "@/lib/helpers";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { taskReminders } from "@/lib/task-automation";

export default function TodayScreen() {
  const router = useRouter();
  const { state, dispatch, now } = useStore();
  const { say } = useUI();
  const [capture, setCapture] = useState<"new" | Task | null>(null);
  const [slot, setSlot] = useState<Task | null>(null);
  const [swapFor, setSwapFor] = useState<Task | null>(null);
  const today = [...state.tasks.filter((task) => task.today)].sort((a, b) => a.order - b.order);
  const done = today.filter((task) => task.done).length;
  const allDone = today.length > 0 && done === today.length;
  const openCount = openTodayCount(state.tasks);
  const todayFull = todayIsFull(state.tasks);
  const plan = buildDailyPlan(state, now);
  const suggested = new Set(plan.suggestions.map(({ task }) => task.id));
  const reminders = taskReminders(state.tasks)
    .filter(({ at }) => at >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime())
    .slice(0, 3);
  const dayPrefix = `${localDateKey(now)}T`;
  const scheduledForToday = (task: Task) => task.scheduledFor?.startsWith(dayPrefix) ? task.scheduledFor : undefined;
  const scheduled: { task: Task; scheduledFor: string }[] = [];
  const waiting: Task[] = [];
  for (const task of state.tasks) {
    if (task.today || task.done) continue;
    const scheduledFor = scheduledForToday(task);
    if (scheduledFor) scheduled.push({ task, scheduledFor });
    else if (!suggested.has(task.id)) waiting.push(task);
  }
  scheduled.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.task.order - b.task.order);
  waiting.sort((a, b) => a.order - b.order);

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
          <TaskTimingSummary task={task} scheduledFor={scheduledFor} />
          {reason ? <Text style={styles.meta}>{reason}</Text> : null}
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
            <Text style={styles.addToday}>{todayFull ? "Add to Today — swap a slot" : "Add to Today"}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHead kicker="Your space. Your pace." />
        <Title>
          {state.user.name.trim()
            ? `${greeting(now)}, ${state.user.name}.`
            : `${greeting(now)}.`}
        </Title>
        <Subtitle>{formatLongDate(now)}</Subtitle>
        <View style={styles.planCard}>
          <View style={styles.planHeader}>
            <SectionLabel>Today’s priorities</SectionLabel>
            {today.length > 0 || scheduled.length > 0 || plan.suggestions.length > 0
              ? <PrimaryButton label="Quick capture" onPress={() => setCapture("new")} /> : null}
          </View>
          <Text style={styles.capacity}>{openCount} of 3 unfinished slots in use</Text>
          <View style={styles.capacityTrack} accessible={false}>
            {[0, 1, 2].map((slot) => (
              <View key={slot} style={[styles.capacitySegment, slot < openCount && styles.capacityFilled]} />
            ))}
          </View>
        </View>

        {today.length === 0 && scheduled.length === 0 && plan.suggestions.length === 0 ? (
          <View style={styles.doneBlock}>
            <Text style={styles.doneTitle}>Nothing on Today yet.</Text>
            {waiting.length > 0 ? (
              <Text style={styles.doneNote}>Choose Add to Today on a task in Up next.</Text>
            ) : null}
            <PrimaryButton
              label={state.tasks.length === 0 ? "Add your first task" : "Add a task"}
              onPress={() => setCapture("new")}
            />
            <View style={styles.emptyLinks}>
              <Pressable onPress={() => router.push("/(tabs)/plan/goals")} hitSlop={8}>
                <Text style={styles.emptyLink}>Goals</Text>
              </Pressable>
              <Pressable onPress={() => router.push("/(tabs)/plan/projects")} hitSlop={8}>
                <Text style={styles.emptyLink}>Projects</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {allDone ? (
          <View style={[styles.doneBlock, styles.completionBlock]}>
            <SunDim size={28} color={colors.primary} />
            <Text style={styles.doneTitle}>That’s enough for today.</Text>
            <Text style={styles.doneNote}>Protect the rest of the evening.</Text>
          </View>
        ) : null}

        {today.length > 0 ? (
          <>
            <View style={styles.sectionHead}>
              <SectionLabel>Today’s steps</SectionLabel>
              <Text style={styles.meta}>
                {done} of {today.length} complete
              </Text>
            </View>
            {today.map((task, index) => (
              <TodayTask
                key={task.id}
                task={task}
                index={index}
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
                    if (todayFull) say("Step reopened. Today’s priorities are full.");
                  } else {
                    completeTaskHaptic(done === today.length - 1);
                  }
                }}
              />
            ))}
          </>
        ) : null}

        {scheduled.length > 0 ? (
          <View style={[styles.scheduledBlock, today.length > 0 && styles.scheduledGap]}>
            <SectionLabel>Scheduled today</SectionLabel>
            {scheduled.map(({ task, scheduledFor }) => waitingRow(task, scheduledFor))}
          </View>
        ) : null}
        <DailyPlanningCard plan={plan} />
        {plan.suggestions.length > 0 ? (
          <View style={[styles.scheduledBlock, styles.scheduledGap]}>
            <SectionLabel>Suggested priorities</SectionLabel>
            {plan.suggestions.map(({ task, reason }) => waitingRow(task, undefined, reason))}
          </View>
        ) : null}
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
        <View style={styles.nextBlock}>
          <View style={styles.queueHeader}>
            <SectionLabel>Up next</SectionLabel>
            <Text style={styles.meta}>{waiting.length} waiting</Text>
          </View>
          {waiting.length === 0 ? (
            <Text style={styles.nextTitle}>Captured tasks and waiting steps appear here.</Text>
          ) : (
            waiting.map((task) => waitingRow(task))
          )}
        </View>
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
  content: { alignSelf: "center", width: "100%", maxWidth: 720, paddingHorizontal: 24, paddingTop: 20, paddingBottom: floatingTab.clearance },
  planCard: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 16,
    borderRadius: 16,
    marginVertical: 24,
    gap: 12,
  },
  planHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  capacity: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 13 },
  capacityTrack: { flexDirection: "row", gap: 6 },
  capacitySegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  capacityFilled: { backgroundColor: colors.primary },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingBottom: 16,
  },
  meta: {
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.regular,
  },
  doneBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: 40,
    gap: 12,
  },
  completionBlock: { marginBottom: 24 },
  doneTitle: {
    color: colors.foreground,
    fontSize: 22,
    fontFamily: fonts.semibold,
    letterSpacing: -0.4,
  },
  doneNote: {
    color: colors.mutedForeground,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fonts.regular,
  },
  emptyLinks: {
    flexDirection: "row",
    gap: 20,
    marginTop: 4,
  },
  emptyLink: {
    color: colors.mutedForeground,
    fontSize: 13,
    fontFamily: fonts.regular,
  },
  nextBlock: { marginTop: 48 },
  scheduledBlock: { gap: 14 },
  scheduledGap: { marginTop: 28 },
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
