import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import { fieldStyles, SheetActions } from "@/components/fields";
import PrimaryButton from "@/components/PrimaryButton";
import { SwapTodayChoices } from "@/components/SwapTodaySheet";
import TaskTimingFields, { useTaskTiming } from "@/components/TaskTimingFields";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { colors, fonts } from "@/constants/theme";
import { ideaQuarantineHint, todayIsFull, uid } from "@/lib/helpers";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const kinds = [{ value: "task", title: "Task" }, { value: "idea", title: "Idea" }] as const;

export default function QuickCaptureForm({
  defaultArea,
  showAreas = false,
  onClose,
}: {
  defaultArea?: string;
  showAreas?: boolean;
  onClose?: () => void;
}) {
  const { state, dispatch } = useStore();
  const { say } = useUI();
  const [kind, setKind] = useState<"task" | "idea">("task");
  const [title, setTitle] = useState("");
  const [selectedArea, setArea] = useState(defaultArea ?? "Life");
  const [missingTitle, setMissingTitle] = useState(false);
  const [savedTaskId, setSavedTaskId] = useState<string | null>(null);
  const [choosingSwap, setChoosingSwap] = useState(false);
  const [showTiming, setShowTiming] = useState(false);
  const timing = useTaskTiming();
  const saving = useRef(false);
  const area = state.areas.includes(selectedArea) ? selectedArea : state.areas[0];
  const isTask = kind === "task";
  const inputLabel = isTask ? "Task title" : "Idea title";
  const saveLabel = isTask ? "Save task" : "Save idea";
  const savedTask = state.tasks.find((task) => task.id === savedTaskId && !task.done);
  const full = todayIsFull(state.tasks);

  useEffect(() => {
    if (!savedTask?.today) return;
    setSavedTaskId(null);
    setChoosingSwap(false);
    say("Added to Today.");
    onClose?.();
  }, [savedTask?.today, onClose, say]);

  function clearSavedTask() {
    setSavedTaskId(null);
    setChoosingSwap(false);
  }

  async function placeSavedTask(outId?: string) {
    if (!savedTask || saving.current) return;
    if (!outId && full) {
      setChoosingSwap(true);
      return;
    }
    saving.current = true;
    try {
      await dispatch(outId
        ? { type: "swap-today-task", outId, inId: savedTask.id }
        : { type: "bring-task-to-today", id: savedTask.id });
    } finally {
      saving.current = false;
    }
  }

  async function save() {
    if (saving.current) return;
    const value = title.trim();
    if (!value) {
      setMissingTitle(true);
      return;
    }
    const taskTiming = isTask ? timing.read() : null;
    if (isTask && !taskTiming) return;

    saving.current = true;
    try {
      const taskId = isTask ? uid("t") : null;
      const saved = await dispatch(taskId
        ? { type: "capture-task", id: taskId, title: value, area, timing: taskTiming ?? undefined }
        : { type: "create-idea", title: value, description: "", area });
      if (!saved) return;
      setTitle((current) => current === title ? "" : current);
      if (taskId) {
        Keyboard.dismiss();
        timing.reset();
        setShowTiming(false);
        setChoosingSwap(false);
        setSavedTaskId(taskId);
      } else {
        say("Idea saved to Idea Quarantine.");
        onClose?.();
      }
    } finally {
      saving.current = false;
    }
  }

  return (
    <View style={styles.form}>
      {savedTask && !savedTask.today ? (
        <View style={styles.savedTask}>
          <Text style={styles.savedTitle}>{savedTask.title}</Text>
          <TaskTimingSummary task={savedTask} />
          <Text accessibilityLiveRegion="polite" style={styles.savedNote}>Task saved to Up next.</Text>
          {choosingSwap && full ? (
            <SwapTodayChoices
              incomingTitle={savedTask.title}
              onCancel={() => setChoosingSwap(false)}
              onChoose={placeSavedTask}
            />
          ) : (
            <View style={styles.savedActions}>
              <PrimaryButton
                label={full ? "Swap onto Today" : "Add to Today"}
                showPlus={false}
                onPress={() => placeSavedTask()}
              />
              <Pressable
                accessibilityRole="button"
                style={styles.keepTask}
                onPress={() => {
                  clearSavedTask();
                  onClose?.();
                }}
              >
                <Text style={styles.savedNote}>Keep in Up next</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
      {onClose && savedTask ? null : (
        <>
          <FilterChoices choices={kinds} value={kind} onChange={(value) => {
            clearSavedTask();
            setKind(value);
          }} label="Capture type" />
          <View>
            <Text style={fieldStyles.label}>{inputLabel}</Text>
            <TextInput
              accessibilityLabel={inputLabel}
              value={title}
              onChangeText={(value) => {
                if (savedTaskId) clearSavedTask();
                setTitle(value);
                setMissingTitle(false);
              }}
              placeholder={isTask ? "What needs doing?" : "What came to mind?"}
              placeholderTextColor={colors.mutedForeground}
              style={fieldStyles.input}
              returnKeyType="done"
              onSubmitEditing={save}
            />
            {missingTitle ? <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a title first.</Text> : null}
          </View>
          {showAreas ? (
            <View>
              <Text style={fieldStyles.label}>Workspace</Text>
              <FilterChoices choices={state.areas.map((name) => ({ value: name, title: name }))}
                value={area} onChange={setArea} label="Workspace" />
            </View>
          ) : null}
          {isTask ? (
            showTiming ? <TaskTimingFields {...timing.fields} /> : (
              <Pressable accessibilityRole="button" style={styles.keepTask} onPress={() => {
                clearSavedTask();
                setShowTiming(true);
              }}>
                <Text style={styles.addTiming}>Add due date or estimate</Text>
              </Pressable>
            )
          ) : null}
          <Text style={fieldStyles.hint}>
            {isTask ? "Save to Up next." : ideaQuarantineHint(state.user.quarantineDays)}
          </Text>
          {onClose ? (
            <SheetActions confirmLabel={saveLabel} onCancel={onClose} onConfirm={save} />
          ) : (
            <PrimaryButton label={saveLabel} showPlus={false} onPress={save} />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  savedTask: {
    gap: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  savedTitle: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  savedNote: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  savedActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: 4 },
  keepTask: { minHeight: 44, justifyContent: "center" },
  addTiming: { color: colors.primary, fontSize: 14, fontFamily: fonts.medium },
});
