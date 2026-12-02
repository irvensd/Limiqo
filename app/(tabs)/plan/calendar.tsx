import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CaretLeft, CaretRight } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import PrimaryButton from "@/components/PrimaryButton";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { localDateKey } from "@/lib/helpers";
import { formatCalendarDay, formatScheduleBlock, formatScheduleTime, shiftCalendarDay, weekDates } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { isDateKey } from "@/lib/task-timing";

const longDay = { weekday: "long", month: "long", day: "numeric" } as const;

export default function CalendarScreen() {
  const { state, now } = useStore();
  const { area: requestedArea, day: requestedDay } = useLocalSearchParams<{ area?: string; day?: string }>();
  const router = useRouter();
  const today = localDateKey(now);
  const [selectedDay, setSelectedDay] = useState(isDateKey(requestedDay) ? requestedDay : today);
  const [editing, setEditing] = useState<"new" | Task | null>(null);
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
  for (const task of state.tasks) {
    if (area && task.area !== area) continue;
    const time = task.scheduledFor ?? null;
    const day = time?.slice(0, 10) ?? (personalTasks.has(task.id) ? task.dueDate : null);
    if (day) {
      const entries = byDay.get(day) ?? [];
      entries.push({ task, time });
      byDay.set(day, entries);
    }
    if (!time && !task.done) available.push(task);
  }
  const agenda = (byDay.get(selectedDay) ?? []).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.task.order - b.task.order);

  return (
    <>
      <CommandPage title={area ? `Calendar · ${area}` : "Calendar"} kicker="Plan" parent={{ pathname: "/(tabs)/plan", params }}>
        <View style={styles.week}>
          <View style={styles.weekHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous week" style={styles.nav}
              onPress={() => setSelectedDay(shiftCalendarDay(selectedDay, -7))}>
              <CaretLeft size={20} color={colors.foreground} />
            </Pressable>
            <Text style={styles.range}>{startLabel} – {endLabel}</Text>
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
                  accessibilityState={{ selected }} onPress={() => setSelectedDay(day)}
                  style={[styles.day, day === today && styles.today, selected && styles.selected]}>
                  <Text style={[styles.weekday, selected && styles.selectedText]}>{formatCalendarDay(day, { weekday: "short" })}</Text>
                  <Text style={[styles.dayNumber, selected && styles.selectedText]}>{day.slice(-2).replace(/^0/, "")}</Text>
                  <View style={[styles.dot, count > 0 && (selected ? styles.selectedDot : styles.scheduledDot)]} />
                </Pressable>
              );
            })}
          </View>
        </View>
        {!days.includes(today) ? (
          <Pressable accessibilityRole="button" style={styles.reset} onPress={() => setSelectedDay(today)}>
            <Text style={styles.link}>This week</Text>
          </Pressable>
        ) : null}

        <View style={styles.agendaHeader}>
          <Text accessibilityRole="header" style={styles.agendaDay}>{formatCalendarDay(selectedDay, longDay)}</Text>
          {available.length ? <PrimaryButton label="Schedule a task" onPress={() => setEditing("new")} /> : null}
        </View>
        {agenda.length === 0 ? <Text style={styles.empty}>No tasks scheduled for this day.</Text> : null}
        {agenda.map(({ task, time }) => {
          const label = time ? formatScheduleTime(time) : "All day";
          return (
            <Pressable key={task.id} accessibilityRole="button"
              accessibilityLabel={`${label}, ${task.title}${task.done ? ", completed" : ""}`} accessibilityHint="Edit schedule"
              onPress={() => setEditing(task)} style={styles.event}>
              <Text style={styles.eventTime}>{time ? formatScheduleBlock(time, task.estimateMinutes) : label}</Text>
              <View style={styles.eventBody}>
                <Text style={[styles.eventTitle, task.done && styles.done]}>{task.title}</Text>
                <TaskTimingSummary task={task} />
              </View>
              <CaretRight size={16} color={colors.mutedForeground} />
            </Pressable>
          );
        })}
        {!available.length && !byDay.size ? (
          <PrimaryButton label="Capture a task" onPress={() => router.navigate({ pathname: "/(tabs)/capture", params })} />
        ) : null}
      </CommandPage>
      {editing ? (
        <ScheduleTaskSheet day={selectedDay} available={available} task={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)} onSave={(day) => {
            setSelectedDay(day);
            setEditing(null);
          }} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  week: { marginTop: 20, marginBottom: 8 },
  weekHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 },
  nav: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondary, borderRadius: 12 },
  range: { flex: 1, color: colors.foreground, fontFamily: fonts.semibold, fontSize: 15, textAlign: "center" },
  days: { flexDirection: "row", gap: 4 },
  day: { flex: 1, minHeight: 70, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  today: { borderColor: colors.primary },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  weekday: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 11 },
  dayNumber: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17 },
  selectedText: { color: colors.primaryForeground },
  dot: { width: 4, height: 4, borderRadius: 2 },
  scheduledDot: { backgroundColor: colors.primary },
  selectedDot: { backgroundColor: colors.primaryForeground },
  reset: { minHeight: 44, justifyContent: "center", alignSelf: "flex-end" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
  agendaHeader: { marginTop: 18, marginBottom: 12, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  agendaDay: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 18 },
  empty: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 14, marginBottom: 16 },
  event: { minHeight: 64, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  eventTime: { minWidth: 65, color: colors.primary, fontFamily: fonts.semibold, fontSize: 14 },
  eventBody: { flex: 1, gap: 3 },
  eventTitle: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 16 },
  done: { color: colors.mutedForeground, textDecorationLine: "line-through" },
});
