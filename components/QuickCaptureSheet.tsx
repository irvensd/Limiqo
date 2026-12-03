import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import ConfirmSheet from "@/components/ConfirmSheet";
import FormModal from "@/components/FormModal";
import QuickCaptureForm from "@/components/QuickCaptureForm";
import TaskTimingFields, { useTaskTiming } from "@/components/TaskTimingFields";
import TaskPlanningFields from "@/components/TaskPlanningFields";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import type { Task, TaskPlanning } from "@/lib/data";
import { emptyPlanning } from "@/lib/task-automation";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

export default function QuickCaptureSheet({ task, onClose }: { task?: Task; onClose: () => void }) {
  const { dispatch } = useStore();
  const { say } = useUI();
  const titleInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [title, setTitle] = useState(task?.title ?? "");
  const [missingTitle, setMissingTitle] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timing = useTaskTiming(task);
  const [planning, setPlanning] = useState<TaskPlanning>(task?.automation ?? emptyPlanning);

  if (!task) {
    return (
      <FormModal open title="Capture" heading="Quick capture" onClose={onClose}
        onShow={() => titleInput.current?.focus()}>
        <QuickCaptureForm titleInputRef={titleInput} onClose={onClose} />
      </FormModal>
    );
  }

  async function save(id: string) {
    const value = title.trim();
    if (!value) {
      setMissingTitle(true);
      return;
    }
    const taskTiming = timing.read();
    if (!taskTiming) return;
    if (await dispatch({ type: "edit-task", id, title: value, timing: taskTiming, planning })) {
      say("Task updated.");
      onClose();
    }
  }

  return (
    <>
      <FormModal open={!confirmDelete} title="Task" heading="Edit task" onClose={onClose}>
        <Text style={fieldStyles.label}>Task title</Text>
        <TextInput
          accessibilityLabel="Task title"
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            setMissingTitle(false);
          }}
          placeholder="What needs doing?"
          placeholderTextColor={colors.mutedForeground}
          style={fieldStyles.input}
        />
        {missingTitle ? <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a title first.</Text> : null}
        <TaskTimingFields {...timing.fields} />
        <TaskPlanningFields planning={planning} onChange={setPlanning}
          hasSchedule={Boolean(task.scheduledFor)} hasDeadline={Boolean(timing.fields.draft.dueDate.trim())} />
        <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} style={styles.delete}>
          <Text style={fieldStyles.hint}>Delete task</Text>
        </Pressable>
        <SheetActions confirmLabel="Save changes" onCancel={onClose} onConfirm={() => save(task.id)} />
      </FormModal>
      <ConfirmSheet
        open={confirmDelete}
        kicker="Task"
        heading="Delete this task?"
        body={`“${task.title}” will be removed from your planner.`}
        confirmLabel="Delete task"
        destructive
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (await dispatch({ type: "delete-task", id: task.id })) {
            say("Task deleted.");
            onClose();
          }
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({ delete: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" } });
