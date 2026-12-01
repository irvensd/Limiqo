import { useState } from "react";
import { Pressable, Text, TextInput } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import TaskTimingFields, { useTaskTiming } from "@/components/TaskTimingFields";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import { faithCommitmentKinds, faithStudyKinds, readFaithStudy, readPrayer, readReadingPlan,
  type FaithCommitment, type FaithStudy, type Prayer, type ReadingPassage, type ReadingPlan } from "@/lib/faith";
import { uid } from "@/lib/helpers";
import type { Action } from "@/lib/planner";
import { useStore } from "@/lib/store";

export type FaithEdit =
  | { type: "reading"; plan?: ReadingPlan }
  | { type: "prayer"; prayer?: Prayer }
  | { type: "study"; study?: FaithStudy };

function Field({ label, value, change, maxLength = 160, multiline = false, placeholder }: {
  label: string; value: string; change: (value: string) => void; maxLength?: number; multiline?: boolean; placeholder?: string;
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={change} maxLength={maxLength}
        multiline={multiline} placeholder={placeholder} placeholderTextColor={colors.mutedForeground}
        style={[fieldStyles.input, multiline && fieldStyles.multiline]} />
    </>
  );
}

export function FaithEditor({ editor, today, onClose }: { editor: FaithEdit; today: string; onClose: () => void }) {
  const { dispatch } = useStore();
  const plan = editor.type === "reading" ? editor.plan : undefined;
  const prayer = editor.type === "prayer" ? editor.prayer : undefined;
  const study = editor.type === "study" ? editor.study : undefined;
  const id = plan?.id ?? prayer?.id ?? study?.id;
  const [title, setTitle] = useState(plan?.title ?? prayer?.title ?? study?.title ?? "");
  const [passages, setPassages] = useState(plan?.passages.map(({ reference }) => reference).join("\n") ?? "");
  const [notes, setNotes] = useState(prayer?.notes ?? study?.notes ?? "");
  const [kind, setKind] = useState<FaithStudy["kind"]>(study?.kind ?? "scripture");
  const [date, setDate] = useState(study?.date ?? today);
  const [reference, setReference] = useState(study?.reference ?? "");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const label = editor.type === "reading" ? "reading plan" : editor.type === "prayer" ? "prayer" : "study entry";

  async function persist(action: Action) {
    if (await dispatch(action)) onClose();
    else setError("Couldn’t save this change. Try again.");
  }

  async function save() {
    try {
      if (editor.type === "reading") {
        const previous = new Map<string, ReadingPassage[]>();
        for (const item of plan?.passages ?? []) {
          const matches = previous.get(item.reference) ?? [];
          matches.push(item);
          previous.set(item.reference, matches);
        }
        const entries = passages.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
          .map((reference) => previous.get(reference)?.shift() ?? { id: uid("passage"), reference, done: false });
        await persist({ type: "save-reading-plan", plan: readReadingPlan({ id: id ?? uid("reading"), title, passages: entries }) });
      } else if (editor.type === "prayer") {
        await persist({ type: "save-prayer", prayer: readPrayer({ id: id ?? uid("prayer"), title, notes, lastPrayedOn: null, answered: false }) });
      } else {
        await persist({ type: "save-faith-study", study: readFaithStudy({ id: id ?? uid("faith-study"), title, kind, date: date.trim(), reference, notes }) });
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save this change.");
    }
  }

  return (
    <FormModal open title="Faith" heading={removing ? "Remove " + label + "?" : (id ? "Edit " : "Add ") + label} onClose={onClose}>
      {removing && id ? (
        <>
          <Text style={fieldStyles.hint}>Remove “{title}” from Faith?</Text>
          <SheetActions confirmLabel={"Remove " + label} onCancel={() => setRemoving(false)} onConfirm={() =>
            persist({ type: editor.type === "reading" ? "delete-reading-plan" : editor.type === "prayer" ? "delete-prayer" : "delete-faith-study", id })} />
        </>
      ) : (
        <>
          <Field label={editor.type === "reading" ? "Reading plan name" : editor.type === "prayer" ? "Prayer request" : "Study topic"}
            value={title} change={setTitle} />
          {editor.type === "reading" ? (
            <Field label="Passages (one per line)" value={passages} change={setPassages} maxLength={30000} multiline
              placeholder={"John 1\nJohn 2"} />
          ) : (
            <>
              {editor.type === "study" ? (
                <>
                  <Text style={fieldStyles.label}>Study type</Text>
                  <FilterChoices label="Study type" choices={faithStudyKinds} value={kind} onChange={setKind} />
                  <Field label="Study date" value={date} change={setDate} maxLength={10} placeholder="YYYY-MM-DD" />
                  <Field label="Reference or resource (optional)" value={reference} change={setReference} />
                </>
              ) : null}
              <Field label={editor.type === "prayer" ? "Prayer notes" : "Study notes"} value={notes} change={setNotes} maxLength={6000} multiline />
            </>
          )}
          <SheetActions confirmLabel={"Save " + label} onCancel={onClose} onConfirm={save} />
          {id ? <Pressable accessibilityRole="button" onPress={() => { setError(""); setRemoving(true); }}>
            <Text style={fieldStyles.hint}>Remove {label}</Text>
          </Pressable> : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
    </FormModal>
  );
}

export function CommitmentEditor({ onClose }: { onClose: () => void }) {
  const { dispatch } = useStore();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<FaithCommitment["kind"]>("sermon");
  const [taskId] = useState(() => uid("t"));
  const [error, setError] = useState("");
  const timing = useTaskTiming();

  async function save() {
    if (!title.trim()) { setError("Enter a commitment name."); return; }
    const value = timing.read();
    if (!value) return;
    if (await dispatch({ type: "create-faith-commitment", commitment: { taskId, kind }, title, timing: value })) onClose();
  }

  return (
    <FormModal open title="Faith" heading="Add commitment" onClose={onClose}>
      <Field label="Commitment name" value={title} change={setTitle} />
      <Text style={fieldStyles.label}>Commitment type</Text>
      <FilterChoices label="Commitment type" choices={faithCommitmentKinds} value={kind} onChange={setKind} />
      <TaskTimingFields {...timing.fields} />
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
      <SheetActions confirmLabel="Add to Plan" onCancel={onClose} onConfirm={save} />
    </FormModal>
  );
}
