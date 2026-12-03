import { useEffect, useRef, useState } from "react";
import { CalendarBlank, CaretDown, Check, Lightbulb, ListChecks, SquaresFour } from "phosphor-react-native";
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
  variant = "sheet",
  onClose,
}: {
  defaultArea?: string;
  variant?: "page" | "sheet";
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
  const [showWorkspaces, setShowWorkspaces] = useState(false);
  const [showTiming, setShowTiming] = useState(false);
  const timing = useTaskTiming();
  const saving = useRef(false);
  const area = state.areas.includes(selectedArea) ? selectedArea : state.areas[0];
  const isTask = kind === "task";
  const inputLabel = isTask ? "Task title" : "Idea title";
  const saveLabel = isTask ? "Save task" : "Save idea";
  const savedTask = state.tasks.find((task) => task.id === savedTaskId && !task.done);
  const full = todayIsFull(state.tasks);
  const composer = variant === "page";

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
      setShowWorkspaces(false);
      if (taskId) {
        Keyboard.dismiss();
        timing.reset();
        setShowTiming(false);
        setChoosingSwap(false);
        setSavedTaskId(taskId);
      } else {
        if (composer) Keyboard.dismiss();
        say("Idea saved to Idea Quarantine.");
        onClose?.();
      }
    } finally {
      saving.current = false;
    }
  }

  function changeKind(value: (typeof kinds)[number]["value"]) {
    clearSavedTask();
    setKind(value);
  }

  function openTiming() {
    clearSavedTask();
    setShowWorkspaces(false);
    setShowTiming(true);
  }

  const titleInput = (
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
      style={composer ? styles.composerInput : fieldStyles.input}
      returnKeyType="done"
      onSubmitEditing={save}
    />
  );
  const titleError = missingTitle
    ? <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a title first.</Text>
    : null;
  const destination = isTask ? "Save to Up next." : ideaQuarantineHint(state.user.quarantineDays);

  return (
    <View style={styles.form}>
      {savedTask && !savedTask.today ? (
        <View style={styles.savedTask}>
          <Text style={styles.savedTitle}>{savedTask.title}</Text>
          <TaskTimingSummary task={savedTask} />
          <Text accessibilityLiveRegion="polite" style={styles.savedNote}>Saved to Up next.</Text>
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
      {composer ? (
        <>
          <View accessibilityLabel="Capture type" style={styles.kindSwitch}>
            {kinds.map(({ value, title: label }) => {
              const active = kind === value;
              const Icon = value === "task" ? ListChecks : Lightbulb;
              return (
                <Pressable
                  key={value} accessibilityRole="button" aria-selected={active}
                  onPress={() => changeKind(value)}
                  style={({ pressed }) => [styles.kind, active && styles.activeKind, pressed && styles.pressed]}
                >
                  <Icon size={17} color={active ? colors.primary : colors.mutedForeground} />
                  <Text style={active ? styles.activeKindLabel : styles.optionLabel}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.composer}>
            {titleInput}
            {titleError}
            {isTask && showTiming ? <TaskTimingFields {...timing.fields} /> : null}
            <View style={styles.toolbar}>
              <Pressable
                accessibilityRole="button" accessibilityLabel={`Workspace: ${area}`}
                aria-expanded={showWorkspaces}
                onPress={() => setShowWorkspaces((open) => !open)}
                style={({ pressed }) => [styles.workspace, pressed && styles.pressed]}
              >
                <SquaresFour size={16} color={colors.mutedForeground} />
                <Text numberOfLines={1} style={styles.workspaceLabel}>{area}</Text>
                <CaretDown size={13} color={colors.mutedForeground} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={saveLabel} onPress={save}
                style={({ pressed }) => [styles.save, pressed && styles.pressed]}>
                <Check size={17} color={colors.primaryForeground} />
                <Text style={styles.saveLabel}>{saveLabel}</Text>
              </Pressable>
            </View>
            {showWorkspaces ? (
              <View style={styles.workspacePicker}>
                <Text style={styles.optionLabel}>Choose a workspace</Text>
                <FilterChoices choices={state.areas.map((name) => ({ value: name, title: name }))}
                  value={area} onChange={(value) => { setArea(value); setShowWorkspaces(false); }} label="Workspace" />
              </View>
            ) : null}
          </View>
          <View style={styles.meta}>
            <Text style={fieldStyles.hint}>{destination}</Text>
            {isTask && !showTiming ? (
              <Pressable accessibilityRole="button" onPress={openTiming} style={styles.timing}>
                <CalendarBlank size={16} color={colors.primary} />
                <Text style={styles.addTiming}>Add due date or estimate</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      ) : savedTask ? null : (
        <>
          <FilterChoices choices={kinds} value={kind} onChange={changeKind} label="Capture type" />
          <View>
            <Text style={fieldStyles.label}>{inputLabel}</Text>
            {titleInput}
            {titleError}
          </View>
          {isTask ? (
            showTiming ? <TaskTimingFields {...timing.fields} /> : (
              <Pressable accessibilityRole="button" style={styles.keepTask} onPress={openTiming}>
                <Text style={styles.addTiming}>Add due date or estimate</Text>
              </Pressable>
            )
          ) : null}
          <Text style={fieldStyles.hint}>{destination}</Text>
          {onClose ? <SheetActions confirmLabel={saveLabel} onCancel={onClose} onConfirm={save} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  kindSwitch: { alignSelf: "flex-start", flexDirection: "row", flexWrap: "wrap", gap: 4, padding: 3, borderRadius: 24, backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.border },
  kind: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 7, borderRadius: 21 },
  activeKind: { backgroundColor: colors.secondary },
  optionLabel: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 14 },
  activeKindLabel: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 14 },
  pressed: { opacity: 0.76 },
  composer: { gap: 6, borderRadius: 24, padding: 12, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  composerInput: { minHeight: 68, paddingHorizontal: 6, color: colors.foreground, fontFamily: fonts.regular, fontSize: 18 },
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  workspace: { minHeight: 44, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 11, borderRadius: 22, backgroundColor: colors.secondary },
  workspaceLabel: { flexShrink: 1, color: colors.foreground, fontFamily: fonts.medium, fontSize: 13 },
  workspacePicker: { gap: 9, marginTop: 5, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  save: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.primary },
  saveLabel: { color: colors.primaryForeground, fontFamily: fonts.semibold, fontSize: 14 },
  meta: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", columnGap: 12, paddingHorizontal: 4 },
  timing: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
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
