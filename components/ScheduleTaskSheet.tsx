import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import AreaDot from "@/components/AreaDot";
import FormModal from "@/components/FormModal";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { formatScheduleTime, parseScheduleTime } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { isDateKey } from "@/lib/task-timing";

export default function ScheduleTaskSheet({ day, available, task, onClose, onSave }: {
  day: string;
  available: Task[];
  task?: Task;
  onClose: () => void;
  onSave: (day: string) => void;
}) {
  const { dispatch } = useStore();
  const [selected, setSelected] = useState(task);
  const [date, setDate] = useState(task?.scheduledFor?.slice(0, 10) ?? day);
  const [time, setTime] = useState(task?.scheduledFor ? formatScheduleTime(task.scheduledFor) : "");
  const [submitted, setSubmitted] = useState(false);
  const saving = useRef(false);
  const dateKey = date.trim();
  const validDate = isDateKey(dateKey);
  const clockTime = parseScheduleTime(time);

  async function changeSchedule(scheduledFor: string | null) {
    if (!selected || saving.current) return;
    saving.current = true;
    try {
      if (await dispatch({ type: "schedule-task", id: selected.id, scheduledFor })) {
        onSave(scheduledFor?.slice(0, 10) ?? day);
      }
    } finally {
      saving.current = false;
    }
  }

  async function save() {
    setSubmitted(true);
    if (validDate && clockTime) await changeSchedule(`${dateKey}T${clockTime}`);
  }

  return (
    <FormModal open title="Calendar" heading={selected ? "Set task time" : "Choose a task"} onClose={onClose}>
      {selected ? (
        <>
          <View style={styles.taskSummary}>
            <Text style={styles.taskTitle}>{selected.title}</Text>
            <TaskTimingSummary task={selected} />
          </View>
          {!task ? (
            <Pressable accessibilityRole="button" style={styles.action} onPress={() => setSelected(undefined)}>
              <Text style={styles.link}>Change task</Text>
            </Pressable>
          ) : null}
          <Text style={fieldStyles.label}>Scheduled date</Text>
          <TextInput accessibilityLabel="Scheduled date" value={date} onChangeText={setDate}
            placeholder="YYYY-MM-DD" placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none" autoCorrect={false} style={fieldStyles.input} />
          {submitted && !validDate ? (
            <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a valid date in YYYY-MM-DD format.</Text>
          ) : null}
          <Text style={fieldStyles.label}>Start time</Text>
          <TextInput accessibilityLabel="Start time" value={time} onChangeText={setTime}
            placeholder="e.g. 2:00 PM" placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={save}
            style={fieldStyles.input} />
          {submitted && !clockTime ? (
            <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a time like 2:00 PM or 14:00.</Text>
          ) : null}
          <SheetActions confirmLabel="Save schedule" onCancel={onClose} onConfirm={save} />
          {task?.scheduledFor ? (
            <Pressable accessibilityRole="button" style={styles.action} onPress={() => changeSchedule(null)}>
              <Text style={fieldStyles.hint}>Remove from calendar</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          {available.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Schedule ${item.title}`}
              accessibilityHint={item.area} onPress={() => setSelected(item)} style={styles.choice}>
              <Text style={styles.taskTitle}>{item.title}</Text>
              <AreaDot area={item.area} />
              <TaskTimingSummary task={item} />
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" style={styles.action} onPress={onClose}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  choice: { minHeight: 44, paddingVertical: 12, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  taskSummary: { gap: 4 },
  taskTitle: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  action: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
