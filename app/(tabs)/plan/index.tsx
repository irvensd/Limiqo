import { useState } from "react";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { ArrowUpRight, CalendarBlank, Check, Stack, Target } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import AreaDot from "@/components/AreaDot";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import PrimaryButton from "@/components/PrimaryButton";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import { SectionLabel } from "@/components/Type";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { todayIsFull } from "@/lib/helpers";
import { useStore } from "@/lib/store";

const statuses = [
  { value: "waiting", title: "Up next" },
  { value: "today", title: "On Today" },
  { value: "completed", title: "Completed" },
] as const;

export default function PlanScreen() {
  const router = useRouter();
  const { area: requestedArea } = useLocalSearchParams<{ area?: string }>();
  const { state, dispatch } = useStore();
  const [status, setStatus] = useState<(typeof statuses)[number]["value"]>("waiting");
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

  function place(task: Task) {
    if (todayFull) setSwapFor(task);
    else void dispatch({ type: "bring-task-to-today", id: task.id });
  }

  return (
    <>
      <CommandPage title="Plan" subtitle="Manage your projects, goals, and the work that moves them forward.">
        <View style={styles.areas}>
          <SectionLabel>Workspace</SectionLabel>
          <FilterChoices
            choices={[{ value: "", title: "All workspaces" }, ...state.areas.map((name) => ({ value: name, title: name }))]}
            value={area}
            onChange={(name) => router.setParams({ area: name })}
            label="Filter by workspace"
          />
        </View>

        <Link href={{ pathname: "/(tabs)/plan/calendar", params }} asChild>
          <Pressable style={styles.calendar}>
            <CalendarBlank size={24} color={colors.primary} />
            <View style={styles.calendarText}>
              <Text style={styles.heading}>Calendar</Text>
              <Text style={styles.detail}>Schedule tasks in your week</Text>
            </View>
            <ArrowUpRight size={16} color={colors.mutedForeground} />
          </Pressable>
        </Link>

        <View style={styles.overview}>
          <Link href={{ pathname: "/(tabs)/plan/goals", params }} asChild>
            <Pressable style={styles.card}>
              <View style={styles.cardTop}>
                <Target size={24} color={colors.primary} />
                <ArrowUpRight size={16} color={colors.mutedForeground} />
              </View>
              <Text style={styles.heading}>Goals</Text>
              <Text style={styles.detail}>{activeGoals} active</Text>
            </Pressable>
          </Link>
          <Link href={{ pathname: "/(tabs)/plan/projects", params }} asChild>
            <Pressable style={styles.card}>
              <View style={styles.cardTop}>
                <Stack size={24} color={colors.primary} />
                <ArrowUpRight size={16} color={colors.mutedForeground} />
              </View>
              <Text style={styles.heading}>Projects</Text>
              <Text style={styles.detail}>{activeProjects} active</Text>
            </Pressable>
          </Link>
        </View>

        <View style={styles.taskHead}>
          <SectionLabel>Tasks</SectionLabel>
          <PrimaryButton label="Capture a task" onPress={() => router.navigate({ pathname: "/(tabs)/capture", params: { area } })} />
        </View>
        <FilterChoices choices={statuses} value={status} onChange={setStatus} label="Task status" />
        {visible.length === 0 ? (
          <Text style={styles.empty}>
            {status === "waiting" ? "No waiting tasks here." : status === "today" ? "No unfinished tasks on Today here." : "No completed tasks here."}
          </Text>
        ) : visible.map((task) => {
          const goal = state.goals.find((item) => item.id === task.goalId);
          const project = state.projects.find((item) => item.id === task.projectId);
          return (
            <View key={task.id} style={styles.task}>
              <View style={styles.taskTop}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: task.done }}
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
              </View>
              <View style={styles.actions}>
                {!task.done && !task.today ? (
                  <ActionChip label={todayFull ? "Swap onto Today" : "Add to Today"} onPress={() => place(task)} />
                ) : null}
                <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`}
                  style={styles.edit} onPress={() => setEditing(task)}>
                  <Text style={styles.editLabel}>Edit task</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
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

const cardSurface = {
  padding: 15, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
};

const styles = StyleSheet.create({
  areas: { marginTop: 24, gap: 10 },
  overview: { flexDirection: "row", gap: 10, marginTop: 16 },
  card: { ...cardSurface, flex: 1, minWidth: 0 },
  calendar: { ...cardSurface, marginTop: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  calendarText: { flex: 1, gap: 3 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13 },
  taskHead: { marginTop: 26, marginBottom: 12, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  empty: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 14, marginTop: 16 },
  task: { paddingVertical: 13, gap: 6, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  taskTop: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  taskText: { flex: 1, gap: 5, paddingTop: 6 },
  checkTarget: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  check: { width: 23, height: 23, borderWidth: 1, borderColor: colors.mutedForeground, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  actions: { marginLeft: 48, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  edit: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  editLabel: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
