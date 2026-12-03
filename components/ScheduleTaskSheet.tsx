import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import AreaDot from "@/components/AreaDot";
import FormModal from "@/components/FormModal";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import TaskPlanningFields from "@/components/TaskPlanningFields";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import type { Task, TaskPlanning } from "@/lib/data";
import { formatScheduleTime, parseScheduleTime, scheduleConflicts } from "@/lib/schedule";
import { emptyPlanning } from "@/lib/task-automation";
import { useStore } from "@/lib/store";
import { isDateKey } from "@/lib/task-timing";

export default function ScheduleTaskSheet({ day, available, task, onCreate, heading, earliestDefaultDay, onClose, onSave }: {
  day: string;
  available: Task[];
  task?: Task;
  heading?: string;
  earliestDefaultDay?: string;
  onCreate?: (scheduledFor: string, planning: TaskPlanning) => Promise<boolean>;
  onClose: () => void;
  onSave: (day: string) => void;
}) {
  const { dispatch, state } = useStore();
  const [selected, setSelected] = useState(task);
  const existingDay = task?.scheduledFor?.slice(0, 10) ?? day;
  const [date, setDate] = useState(earliestDefaultDay && existingDay < earliestDefaultDay ? earliestDefaultDay : existingDay);
  const [time, setTime] = useState(task?.scheduledFor ? formatScheduleTime(task.scheduledFor) : "");
  const [submitted, setSubmitted] = useState(false);
  const [planning, setPlanning] = useState<TaskPlanning>(task?.automation ?? emptyPlanning);
  const saving = useRef(false);
  const dateInput = useRef<ComponentRef<typeof TextInput>>(null);
  const timeInput = useRef<ComponentRef<typeof TextInput>>(null);
  const dateKey = date.trim();
  const validDate = isDateKey(dateKey);
  const clockTime = parseScheduleTime(time);
  const scheduledValue = validDate && clockTime ? `${dateKey}T${clockTime}` : null;
  const conflicts = scheduledValue && selected ? scheduleConflicts(state.tasks, selected, scheduledValue) : [];

  async function changeSchedule(scheduledFor: string | null) {
    if (!selected || saving.current) return;
    saving.current = true;
    try {
      const saved = onCreate
        ? Boolean(scheduledFor && await onCreate(scheduledFor, planning))
        : await dispatch({ type: "schedule-task", id: selected.id, scheduledFor, planning: scheduledFor ? planning : undefined });
      if (saved) {
        const allDay = state.personal.items.some(({ taskId }) => taskId === selected.id) ? selected.dueDate : null;
        onSave(scheduledFor?.slice(0, 10) ?? allDay ?? day);
      }
    } finally {
      saving.current = false;
    }
  }

  async function save() {
    setSubmitted(true);
    if (scheduledValue) {
      await changeSchedule(scheduledValue);
    } else if (!validDate) {
      dateInput.current?.focus();
    } else {
      timeInput.current?.focus();
    }
  }

  return (
    <FormModal open title="Calendar" heading={heading ?? (onCreate ? "Schedule application event" : selected ? "Set task time" : "Choose a task")} onClose={onClose}>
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
          <TextInput ref={dateInput} accessibilityLabel="Scheduled date" aria-invalid={submitted && !validDate}
            value={date} onChangeText={setDate}
            placeholder="YYYY-MM-DD" placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none" autoCorrect={false} style={fieldStyles.input} />
          {submitted && !validDate ? (
            <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a valid date in YYYY-MM-DD format.</Text>
          ) : null}
          <Text style={fieldStyles.label}>Start time</Text>
          <TextInput ref={timeInput} accessibilityLabel="Start time" aria-invalid={submitted && !clockTime}
            value={time} onChangeText={setTime}
            placeholder="e.g. 2:00 PM" placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={conflicts.length ? undefined : save}
            style={fieldStyles.input} />
          {submitted && !clockTime ? (
            <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a time like 2:00 PM or 14:00.</Text>
          ) : null}
          {conflicts.length ? <Text accessibilityRole="alert" style={fieldStyles.hint}>
            Overlaps with {conflicts.map((item) => item.title).join(", ")}.
          </Text> : null}
          <TaskPlanningFields planning={planning} onChange={setPlanning} hasSchedule hasDeadline={Boolean(selected.dueDate)}
            initiallyOpen={Boolean(onCreate)} />
          <SheetActions confirmLabel={conflicts.length ? "Save despite overlap" : "Save schedule"} onCancel={onClose} onConfirm={save} />
          {task?.scheduledFor ? (
            <Pressable accessibilityRole="button" style={styles.action} onPress={() => changeSchedule(null)}>
              <Text style={fieldStyles.hint}>{task.dueDate && state.personal.items.some(({ taskId }) => taskId === task.id)
                ? "Remove time" : "Remove from calendar"}</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          {available.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Schedule ${item.title}`}
              accessibilityHint={item.area} onPress={() => {
                setSelected(item);
                setPlanning(item.automation ?? emptyPlanning);
              }} style={styles.choice}>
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
