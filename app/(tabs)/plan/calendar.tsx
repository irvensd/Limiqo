import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarBlank, CaretLeft, CaretRight, Check, PencilSimple, Plus } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import PrimaryButton from "@/components/PrimaryButton";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { localDateKey, todayIsFull } from "@/lib/helpers";
import { formatCalendarDay, formatScheduleBlock, formatScheduleTime, shiftCalendarDay, weekDates } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { isDateKey } from "@/lib/task-timing";
import { useUI } from "@/lib/ui";

const longDay = { weekday: "long", month: "long", day: "numeric" } as const;

export default function CalendarScreen() {
  const { state, now, dispatch } = useStore();
  const { say } = useUI();
  const { area: requestedArea, day: requestedDay } = useLocalSearchParams<{ area?: string; day?: string }>();
  const router = useRouter();
  const today = localDateKey(now);
  const [selectedDay, setSelectedDay] = useState(isDateKey(requestedDay) ? requestedDay : today);
  const [editing, setEditing] = useState<"new" | Task | null>(null);
  const [swapFor, setSwapFor] = useState<Task | null>(null);
  useEffect(() => {
    if (isDateKey(requestedDay)) setSelectedDay(requestedDay);
  }, [requestedDay]);
  const area = requestedArea && state.areas.includes(requestedArea) ? requestedArea : undefined;
  const params = area ? { area } : undefined;
  const days = weekDates(selectedDay);
  const start = days[0];
  const end = days[days.length - 1];
  const startLabel = formatCalendarDay(start, {
    month: "short", day: "numeric", year: start.slice(0, -6) === end.slice(0, -6) ? undefined : "numeric",
  });
  const endLabel = formatCalendarDay(end, { month: "short", day: "numeric", year: "numeric" });

  const personalTasks = new Set(state.personal.items.map(({ taskId }) => taskId));
  const byDay = new Map<string, { task: Task; time: string | null }[]>();
  const available: Task[] = [];
  const untimed: Task[] = [];
  for (const task of state.tasks) {
    if (area && task.area !== area) continue;
    const time = task.scheduledFor ?? null;
    const day = time?.slice(0, 10) ?? (personalTasks.has(task.id) ? task.dueDate : null);
    if (day) {
      const entries = byDay.get(day) ?? [];
      entries.push({ task, time });
      byDay.set(day, entries);
    }
    if (!time && !task.done) {
      available.push(task);
      if (!day) untimed.push(task);
    }
  }
  const agenda = (byDay.get(selectedDay) ?? []).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.task.order - b.task.order);
  untimed.sort((a, b) => a.order - b.order);
  const todayFull = todayIsFull(state.tasks);

  async function addToToday(task: Task) {
    if (todayFull) {
      setSwapFor(task);
    } else if (await dispatch({ type: "bring-task-to-today", id: task.id })) {
      say("Added to Today.");
    }
  }

  return (
    <>
      <CommandPage title={area ? `Calendar · ${area}` : "Calendar"} kicker="Plan" parent={{ pathname: "/(tabs)/plan", params }}>
        <View style={styles.week}>
          <View style={styles.weekHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous week" style={styles.nav}
              onPress={() => setSelectedDay(shiftCalendarDay(selectedDay, -7))}>
              <CaretLeft size={20} color={colors.foreground} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.range}>{startLabel} – {endLabel}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next week" style={styles.nav}
              onPress={() => setSelectedDay(shiftCalendarDay(selectedDay, 7))}>
              <CaretRight size={20} color={colors.foreground} />
            </Pressable>
          </View>
          <View style={styles.days}>
            {days.map((day) => {
              const selected = day === selectedDay;
              const count = byDay.get(day)?.length ?? 0;
              const label = formatCalendarDay(day, { ...longDay, year: "numeric" });
              const detail = count ? `, ${count} scheduled ${count === 1 ? "task" : "tasks"}` : "";
              return (
                <Pressable key={day} accessibilityRole="button" accessibilityLabel={`${label}${detail}`}
                  aria-selected={selected} onPress={() => setSelectedDay(day)}
                  style={({ pressed }) => [styles.day, day === today && styles.today, selected && styles.selected, pressed && styles.pressed]}>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.weekday, selected && styles.selectedText]}>{formatCalendarDay(day, { weekday: "short" })}</Text>
                  <Text style={[styles.dayNumber, selected && styles.selectedText]}>{day.slice(-2).replace(/^0/, "")}</Text>
                  <View style={[styles.dot, count > 0 && (selected ? styles.selectedDot : styles.scheduledDot)]} />
                </Pressable>
              );
            })}
          </View>
        </View>
        {selectedDay !== today ? (
          <Pressable accessibilityRole="button" style={styles.reset} onPress={() => setSelectedDay(today)}>
            <Text style={styles.link}>{days.includes(today) ? "Today" : "This week"}</Text>
          </Pressable>
        ) : null}

        <View style={styles.agendaHeader}>
          <Text accessibilityRole="header" style={styles.agendaDay}>{formatCalendarDay(selectedDay, longDay)}</Text>
          {available.length ? (
            <PrimaryButton label="Schedule a task" onPress={() => setEditing("new")} />
          ) : (
            <PrimaryButton label="Capture a task" onPress={() => router.navigate({ pathname: "/(tabs)/capture", params })} />
          )}
        </View>
        <View style={styles.panel}>
          {agenda.length === 0 ? (
            <View style={styles.empty}>
              <CalendarBlank size={20} color={colors.primary} />
              <Text style={styles.detail}>No tasks scheduled for this day.</Text>
            </View>
          ) : agenda.map(({ task, time }, index) => {
            const label = time ? formatScheduleTime(time) : "All day";
            const action = todayFull ? "Swap onto Today" : "Add to Today";
            return (
              <View key={task.id} style={[styles.event, index > 0 && styles.divider]}>
                <Pressable accessibilityRole="button"
                  accessibilityLabel={`${label}, ${task.title}${task.done ? ", completed" : ""}`} accessibilityHint="Edit schedule"
                  onPress={() => setEditing(task)} style={({ pressed }) => [styles.editRow, pressed && styles.pressed]}>
                  <View style={styles.eventBody}>
                    <Text style={styles.eventTime}>{time ? formatScheduleBlock(time, task.estimateMinutes) : label}</Text>
                    <Text style={[styles.eventTitle, task.done && styles.done]}>{task.title}</Text>
                    <TaskTimingSummary task={task} />
                  </View>
                  <View style={styles.editIcon}>
                    <PencilSimple size={17} color={colors.mutedForeground} />
                  </View>
                </Pressable>
                {task.done ? null : task.today ? (
                  <View style={styles.onToday}>
                    <Check size={15} color={colors.primary} />
                    <Text style={styles.link}>On Today</Text>
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${action}: ${task.title}`}
                    onPress={() => void addToToday(task)} style={({ pressed }) => [styles.todayAction, pressed && styles.pressed]}>
                    <Plus size={16} color={colors.primary} />
                    <Text style={styles.link}>{action}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.queue}>
          <View style={styles.queueHeading}>
            <Text accessibilityRole="header" style={styles.agendaDay}>Needs a time</Text>
            {untimed.length ? <Text style={styles.detail}>{untimed.length} unscheduled</Text> : null}
          </View>
          {untimed.length ? (
            <View style={styles.panel}>
              {untimed.slice(0, 3).map((task, index) => (
                <Pressable key={task.id} accessibilityRole="button" accessibilityLabel={`Set time for ${task.title}`}
                  onPress={() => setEditing(task)}
                  style={({ pressed }) => [styles.queueRow, index > 0 && styles.divider, pressed && styles.pressed]}>
                  <View style={styles.eventBody}>
                    <Text style={styles.eventTitle}>{task.title}</Text>
                    <TaskTimingSummary task={task} />
                  </View>
                  <CaretRight size={16} color={colors.mutedForeground} />
                </Pressable>
              ))}
              {untimed.length > 3 ? (
                <Pressable accessibilityRole="button" onPress={() => setEditing("new")}
                  style={[styles.queueRow, styles.divider]}>
                  <Text style={styles.link}>See all tasks to schedule</Text>
                  <CaretRight size={16} color={colors.primary} />
                </Pressable>
              ) : null}
            </View>
          ) : <Text style={styles.detail}>No unscheduled tasks.</Text>}
        </View>
      </CommandPage>
      {editing ? (
        <ScheduleTaskSheet day={selectedDay} available={available} task={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)} onSave={(day) => {
            setSelectedDay(day);
            setEditing(null);
          }} />
      ) : null}
      <SwapTodaySheet open={Boolean(swapFor)} incomingTitle={swapFor?.title ?? ""}
        onClose={() => setSwapFor(null)} onChoose={async (outId) => {
          if (swapFor && await dispatch({ type: "swap-today-task", outId, inId: swapFor.id })) {
            setSwapFor(null);
            say("Added to Today.");
          }
        }} />
    </>
  );
}

const styles = StyleSheet.create({
  week: { marginTop: 8, padding: 6, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, gap: 6 },
  weekHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  nav: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondary, borderRadius: 22 },
  range: { flex: 1, color: colors.foreground, fontFamily: fonts.semibold, fontSize: 14, textAlign: "center" },
  days: { flexDirection: "row", gap: 2 },
  day: { flex: 1, minWidth: 0, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 12, borderWidth: 1, borderColor: "transparent" },
  today: { borderColor: colors.primary },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  weekday: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 11 },
  dayNumber: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17 },
  selectedText: { color: colors.primaryForeground },
  dot: { width: 4, height: 4, borderRadius: 2 },
  scheduledDot: { backgroundColor: colors.primary },
  selectedDot: { backgroundColor: colors.primaryForeground },
  pressed: { opacity: 0.76 },
  reset: { minHeight: 44, justifyContent: "center", alignSelf: "flex-end" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
  agendaHeader: { marginTop: 18, marginBottom: 12, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  agendaDay: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 19 },
  panel: { paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  empty: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14 },
  detail: { flexShrink: 1, color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  event: { paddingVertical: 12, gap: 6 },
  editRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  editIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  eventTime: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 13, fontVariant: ["tabular-nums"] },
  eventBody: { flex: 1, minWidth: 0, gap: 3 },
  eventTitle: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 16 },
  done: { color: colors.mutedForeground, textDecorationLine: "line-through" },
  todayAction: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.secondary },
  onToday: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 5 },
  queue: { marginTop: 24, gap: 10 },
  queueHeading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  queueRow: { minHeight: 52, paddingVertical: 10, gap: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
