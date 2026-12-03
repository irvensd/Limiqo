import { useState } from "react";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { CalendarBlank, CaretDown, Check, ListChecks, PencilSimple, Plus, SquaresFour, Stack, Target } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import AreaDot from "@/components/AreaDot";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { todayIsFull } from "@/lib/helpers";
import { useStore } from "@/lib/store";

const statuses = [
  { value: "waiting", title: "Up next" },
  { value: "today", title: "On Today" },
  { value: "completed", title: "Completed" },
] as const;

const emptyMessages = {
  waiting: "No waiting tasks here.",
  today: "No unfinished tasks on Today here.",
  completed: "No completed tasks here.",
};

export default function PlanScreen() {
  const router = useRouter();
  const { area: requestedArea } = useLocalSearchParams<{ area?: string }>();
  const { state, dispatch } = useStore();
  const [status, setStatus] = useState<(typeof statuses)[number]["value"]>("waiting");
  const [showWorkspaces, setShowWorkspaces] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [swapFor, setSwapFor] = useState<Task | null>(null);
  const area = requestedArea && state.areas.includes(requestedArea) ? requestedArea : "";
  const inArea = (item: { area: string }) => !area || item.area === area;
  const tasksInArea = state.tasks.filter(inArea);
  const visible = tasksInArea.filter((task) => {
    if (status === "completed") return task.done;
    if (task.done) return false;
    return task.today === (status === "today");
  }).sort((a, b) => status === "completed" ? b.order - a.order : a.order - b.order);
  const activeGoals = state.goals.filter((goal) => inArea(goal) && goal.status === "active").length;
  const activeProjects = state.projects.filter((project) => inArea(project) && project.status === "active").length;
  const todayFull = todayIsFull(state.tasks);
  const params = area ? { area } : undefined;
  const workspaceLabel = area || "All workspaces";
  const destinations = [
    { pathname: "/(tabs)/plan/calendar", title: "Calendar", detail: "Week view", Icon: CalendarBlank },
    { pathname: "/(tabs)/plan/projects", title: "Projects", detail: `${activeProjects} active`, Icon: Stack },
    { pathname: "/(tabs)/plan/goals", title: "Goals", detail: `${activeGoals} active`, Icon: Target },
  ] as const;

  function place(task: Task) {
    if (todayFull) setSwapFor(task);
    else void dispatch({ type: "bring-task-to-today", id: task.id });
  }

  return (
    <>
      <CommandPage title="Plan">
        <View style={styles.destinations} accessibilityLabel="Planning tools">
          {destinations.map(({ pathname, title, detail, Icon }) => (
            <Link key={pathname} href={{ pathname, params }} asChild>
              <Pressable style={styles.destination} accessibilityLabel={title} accessibilityHint={detail}>
                <Icon size={22} color={colors.primary} />
                <Text style={styles.heading}>{title}</Text>
                <Text style={styles.detail}>{detail}</Text>
              </Pressable>
            </Link>
          ))}
        </View>

        <View style={styles.taskHead}>
          <Text accessibilityRole="header" style={styles.taskHeading}>Tasks</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Capture a task"
            onPress={() => router.navigate({ pathname: "/(tabs)/capture", params: { area } })}
            style={({ pressed }) => [styles.capture, pressed && styles.pressed]}>
            <Plus size={16} color={colors.primaryForeground} />
            <Text style={styles.captureLabel}>Capture a task</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Filter workspace: ${workspaceLabel}`}
          aria-expanded={showWorkspaces} onPress={() => setShowWorkspaces((open) => !open)}
          style={({ pressed }) => [styles.workspace, pressed && styles.pressed]}>
          <SquaresFour size={16} color={colors.mutedForeground} />
          <Text numberOfLines={1} style={styles.workspaceLabel}>{workspaceLabel}</Text>
          <CaretDown size={14} color={colors.mutedForeground} />
        </Pressable>
        {showWorkspaces ? (
          <View style={styles.workspaceChoices}>
            <FilterChoices
              choices={[{ value: "", title: "All workspaces" }, ...state.areas.map((name) => ({ value: name, title: name }))]}
              value={area}
              onChange={(name) => { router.setParams({ area: name }); setShowWorkspaces(false); }}
              label="Filter by workspace"
            />
          </View>
        ) : null}
        <View style={styles.statuses} accessibilityLabel="Task status">
          {statuses.map(({ value, title }) => {
            const active = status === value;
            return (
              <Pressable key={value} accessibilityRole="button" aria-selected={active}
                onPress={() => setStatus(value)}
                style={({ pressed }) => [styles.status, active && styles.selectedStatus, pressed && styles.pressed]}>
                <Text style={[styles.statusLabel, active && styles.selectedLabel]}>{title}</Text>
              </Pressable>
            );
          })}
        </View>
        {visible.length === 0 ? (
          <View style={styles.empty}>
            <ListChecks size={24} color={colors.primary} />
            <Text style={styles.detail}>{emptyMessages[status]}</Text>
          </View>
        ) : (
          <View style={styles.taskList}>
            {visible.map((task, index) => {
              const goal = state.goals.find((item) => item.id === task.goalId);
              const project = state.projects.find((item) => item.id === task.projectId);
              return (
                <View key={task.id} style={[styles.task, index > 0 && styles.taskDivider]}>
                  <View style={styles.taskTop}>
                    <Pressable
                      accessibilityRole="checkbox"
                      aria-checked={task.done}
                      accessibilityLabel={`${task.done ? "Reopen" : "Complete"} ${task.title}`}
                      style={styles.checkTarget}
                      onPress={() => dispatch({ type: "toggle-task", id: task.id })}
                    >
                      <View style={[styles.check, task.done && styles.checked]}>
                        {task.done ? <Check size={15} weight="bold" color={colors.primaryForeground} /> : null}
                      </View>
                    </Pressable>
                    <View style={styles.taskText}>
                      <Text style={styles.heading}>{task.title}</Text>
                      <TaskTimingSummary task={task} />
                      <AreaDot area={task.area} />
                      {goal || project ? <Text style={styles.detail}>{goal?.title ?? project?.name}</Text> : null}
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`}
                      style={({ pressed }) => [styles.edit, pressed && styles.pressed]} onPress={() => setEditing(task)}>
                      <PencilSimple size={17} color={colors.mutedForeground} />
                    </Pressable>
                  </View>
                  {!task.done && !task.today ? (
                    <View style={styles.actions}>
                      <ActionChip label={todayFull ? "Swap onto Today" : "Add to Today"} onPress={() => place(task)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </CommandPage>
      {editing ? <QuickCaptureSheet task={editing} onClose={() => setEditing(null)} /> : null}
      <SwapTodaySheet
        open={Boolean(swapFor)}
        incomingTitle={swapFor?.title ?? ""}
        onClose={() => setSwapFor(null)}
        onChoose={async (outId) => {
          if (swapFor && await dispatch({ type: "swap-today-task", outId, inId: swapFor.id })) setSwapFor(null);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  destinations: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  destination: {
    flexGrow: 1, flexBasis: 76, minWidth: 0, paddingHorizontal: 6, paddingVertical: 13, gap: 5,
    alignItems: "center", borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13 },
  taskHead: { marginTop: 24, marginBottom: 12, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  taskHeading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 22 },
  capture: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.primary },
  captureLabel: { color: colors.primaryForeground, fontFamily: fonts.semibold, fontSize: 14 },
  pressed: { opacity: 0.76 },
  workspace: { alignSelf: "flex-start", maxWidth: "100%", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.secondary },
  workspaceLabel: { flexShrink: 1, color: colors.foreground, fontFamily: fonts.medium, fontSize: 14 },
  workspaceChoices: { marginTop: 9, padding: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  statuses: { flexDirection: "row", flexWrap: "wrap", gap: 3, padding: 3, marginTop: 16, borderRadius: 23, backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.border },
  status: { flexGrow: 1, minHeight: 44, paddingHorizontal: 6, justifyContent: "center", alignItems: "center", borderRadius: 20 },
  selectedStatus: { backgroundColor: colors.secondary },
  statusLabel: { textAlign: "center", color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 13 },
  selectedLabel: { color: colors.foreground, fontFamily: fonts.semibold },
  empty: { minHeight: 84, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, marginTop: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  taskList: { marginTop: 12, borderRadius: 16, paddingHorizontal: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  task: { paddingVertical: 10, gap: 6 },
  taskDivider: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  taskTop: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  taskText: { flex: 1, gap: 5, paddingTop: 6 },
  checkTarget: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  check: { width: 23, height: 23, borderWidth: 1, borderColor: colors.mutedForeground, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  actions: { alignItems: "flex-start", marginLeft: 48 },
  edit: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
});
