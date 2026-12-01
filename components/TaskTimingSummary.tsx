import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { colors, fonts } from "@/constants/theme";
import type { Task, TaskTiming } from "@/lib/data";
import { formatScheduleTime } from "@/lib/schedule";

export default function TaskTimingSummary({ task, scheduledFor, style }: {
  task: Partial<TaskTiming> & Pick<Task, "automation">;
  scheduledFor?: string;
  style?: StyleProp<TextStyle>;
}) {
  const { dueDate, estimateMinutes } = task;
  const repeat = task.automation?.repeat;
  if (!dueDate && !estimateMinutes && !scheduledFor && !repeat) return null;

  const due = dueDate && new Date(`${dueDate}T00:00:00.000Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: Number(dueDate.slice(0, 4)) === new Date().getFullYear() ? undefined : "numeric",
    timeZone: "UTC",
  });
  const summary = [
    scheduledFor && `Scheduled at ${formatScheduleTime(scheduledFor)}`,
    due && `Due ${due}`,
    estimateMinutes && `${estimateMinutes} min`,
    repeat && `Repeats ${repeat}`,
  ].filter(Boolean).join(" · ");
  return <Text style={[styles.summary, style]}>{summary}</Text>;
}

const styles = StyleSheet.create({
  summary: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 12, lineHeight: 18 },
});
