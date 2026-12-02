import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import ProgressBar from "@/components/ProgressBar";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { buildReviewAnalytics, type AnalyticsPeriod } from "@/lib/review-analytics";
import { formatCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { isEstimateMinutes } from "@/lib/task-timing";

const periods = [{ value: "7", title: "Last 7 days" }, { value: "30", title: "Last 30 days" }] as const;
const dateLabel = (day: string) => formatCalendarDay(day, { month: "short", day: "numeric" });
const goalStatuses = { active: "Active", reached: "Reached", released: "Released" } as const;
const visibleMisses = 5;

export default function ReviewAnalytics() {
  const { state, now } = useStore();
  const [period, setPeriod] = useState<(typeof periods)[number]["value"]>("7");
  const [showMisses, setShowMisses] = useState(false);
  const [logging, setLogging] = useState(false);
  const report = useMemo(() => buildReviewAnalytics(state, now, Number(period) as AnalyticsPeriod), [state, now, period]);
  const repeatCount = report.repeats.onTime + report.repeats.late + report.repeats.open;
  const largest = Math.max(1, ...report.trend.map(({ count }) => count));
  const missed = showMisses ? report.missed : report.missed.slice(0, visibleMisses);

  return (
    <View style={styles.analytics}>
      <FilterChoices label="Analytics date range" choices={periods} value={period} onChange={(value) => {
        setPeriod(value);
        setShowMisses(false);
      }} />
      <Text style={styles.detail}>{dateLabel(report.start)} – {dateLabel(report.today)}</Text>

      <View style={styles.card}>
        <SectionLabel>Task completion trend</SectionLabel>
        <Text style={styles.value}>{report.completed.length} {report.completed.length === 1 ? "task" : "tasks"} completed</Text>
        {report.completed.length ? report.trend.map(({ from, through, count }) => (
          <View key={from} style={styles.trendRow}>
            <Text style={[styles.detail, styles.trendLabel]}>
              {from === through ? dateLabel(from) : dateLabel(from) + " – " + dateLabel(through)}
            </Text>
            <View style={styles.trendBar}><ProgressBar value={100 * count / largest} /></View>
            <Text style={styles.count}>{count}</Text>
          </View>
        )) : <Text style={styles.detail}>Completed tasks with a recorded date will appear here.</Text>}
      </View>

      <View style={styles.card}>
        <SectionLabel>Missed commitments</SectionLabel>
        {missed.length ? (
          <>
            <Text style={styles.value}>{report.missed.length} {report.missed.length === 1 ? "commitment" : "commitments"} missed</Text>
            <Text style={styles.detail}>Tasks that stayed open past their scheduled day or due date.</Text>
            {missed.map(({ task, day, kind }) => (
              <View key={task.id} style={styles.item}>
                <Text style={styles.value}>{task.title}</Text>
                <Text style={styles.detail}>{kind} {dateLabel(day)} · {task.done ? "Finished late" : "Still open"} · {task.area}</Text>
              </View>
            ))}
            {report.missed.length > visibleMisses ? (
              <ActionChip label={showMisses ? "Show fewer" : "Show all missed commitments"} onPress={() => setShowMisses(!showMisses)} />
            ) : null}
          </>
        ) : <Text style={styles.detail}>No missed commitments recorded in this range.</Text>}
      </View>

      <View style={styles.card}>
        <SectionLabel>Routine consistency</SectionLabel>
        {repeatCount ? (
          <>
            <Text style={styles.value}>{report.repeats.onTime} of {repeatCount} repeat occurrences on time</Text>
            <ProgressBar value={100 * report.repeats.onTime / repeatCount} />
            <Text style={styles.detail}>{report.repeats.late} finished late · {report.repeats.open} still open past their date</Text>
            <Text style={styles.detail}>Counts repeat occurrences recorded in Plan.</Text>
          </>
        ) : <Text style={styles.detail}>Repeating tasks show up as they’re completed or pass their planned day.</Text>}
        {report.workouts.map(({ routine, count }) => (
          <View key={routine.id} style={styles.item}>
            <Text style={styles.value}>{routine.name}</Text>
            <Text style={styles.detail}>{count} {count === 1 ? "workout" : "workouts"} logged in this range</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.headingRow}>
          <SectionLabel>Time spent by area</SectionLabel>
          {report.completed.length ? <ActionChip label="Log task time" onPress={() => setLogging(true)} /> : null}
        </View>
        {report.areaTime.length ? (
          <>
            <Text style={styles.detail}>Task time and study sessions are shown separately. Estimates cover completed tasks without a time log.</Text>
            {report.areaTime.map(({ area, taskMinutes, studyMinutes, estimatedMinutes }) => (
              <View key={area} style={styles.item}>
                <Text style={styles.value}>{area}</Text>
                {taskMinutes ? <Text style={styles.detail}>{taskMinutes} min logged on tasks</Text> : null}
                {studyMinutes ? <Text style={styles.detail}>{studyMinutes} min from study sessions</Text> : null}
                {estimatedMinutes ? <Text style={styles.detail}>{estimatedMinutes} min estimated</Text> : null}
              </View>
            ))}
          </>
        ) : <Text style={styles.detail}>Log time on a completed task or record a study session to see it here.</Text>}
      </View>

      <View style={styles.card}>
        <SectionLabel>Goal progress</SectionLabel>
        {!report.goals.length ? <Text style={styles.detail}>Goals in Plan appear here with their linked steps.</Text> : null}
        {report.goals.map(({ goal, done, total, recent }) => (
          <View key={goal.id} style={styles.item}>
            <View style={styles.headingRow}>
              <Text style={[styles.value, styles.goalTitle]}>{goal.title}</Text>
              <Text style={styles.count}>{goal.progress}%</Text>
            </View>
            <ProgressBar value={goal.progress} />
            <Text style={styles.detail}>{goalStatuses[goal.status]} · {done} of {total} steps complete · {recent} completed in this range</Text>
          </View>
        ))}
      </View>

      {logging ? <TaskTimeSheet tasks={report.completed} onClose={() => setLogging(false)} /> : null}
    </View>
  );
}

function TaskTimeSheet({ tasks, onClose }: {
  tasks: { task: Task; day: string }[];
  onClose: () => void;
}) {
  const { dispatch } = useStore();
  const [selected, setSelected] = useState<Task | null>(null);
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState("");

  async function save() {
    if (!selected) return;
    const text = minutes.trim();
    const value = text ? Number(text) : null;
    if (value !== null && (!/^\d+$/.test(text) || !isEstimateMinutes(value))) {
      setError("Enter a positive whole number of minutes.");
      return;
    }
    if (await dispatch({ type: "set-task-time", id: selected.id, minutes: value })) onClose();
  }

  return (
    <FormModal open title="Review" heading={selected ? "Log time on task" : "Choose a completed task"} onClose={onClose}>
      {selected ? (
        <>
          <Text style={styles.value}>{selected.title}</Text>
          <Text style={fieldStyles.label}>Time spent (minutes)</Text>
          <TextInput accessibilityLabel="Time spent (minutes)" inputMode="numeric" style={fieldStyles.input}
            value={minutes} onChangeText={(value) => { setMinutes(value); setError(""); }} />
          <Text style={fieldStyles.hint}>Leave blank to clear the time log.</Text>
          {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
          <SheetActions confirmLabel="Save time" onCancel={onClose} onConfirm={save} />
        </>
      ) : tasks.map(({ task, day }) => (
        <Pressable key={task.id} accessibilityRole="button" accessibilityLabel={"Log time for " + task.title} style={styles.taskChoice}
          onPress={() => { setSelected(task); setMinutes(task.timeSpentMinutes?.toString() ?? ""); }}>
          <Text style={styles.value}>{task.title}</Text>
          <Text style={styles.detail}>{dateLabel(day)} · {task.area}{task.timeSpentMinutes ? " · " + task.timeSpentMinutes + " min logged" : ""}</Text>
        </Pressable>
      ))}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  analytics: { gap: 12, marginTop: 14 },
  card: { padding: 14, gap: 10, borderWidth: 1, borderRadius: 14, borderColor: colors.border, backgroundColor: colors.card },
  headingRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  trendRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 24 },
  trendLabel: { minWidth: 106 },
  trendBar: { flex: 1 },
  item: { paddingTop: 8, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  taskChoice: { paddingVertical: 12, gap: 4, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  value: { fontSize: 15, lineHeight: 22, color: colors.foreground, fontFamily: fonts.medium },
  goalTitle: { flexShrink: 1 },
  detail: { fontSize: 13, lineHeight: 19, color: colors.mutedForeground, fontFamily: fonts.regular },
  count: { fontSize: 14, color: colors.foreground, fontFamily: fonts.semibold },
});
