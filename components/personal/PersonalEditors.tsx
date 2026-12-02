import { useState } from "react";
import { Pressable, Text, TextInput } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import TaskPlanningFields from "@/components/TaskPlanningFields";
import TaskTimingFields, { useTaskTiming } from "@/components/TaskTimingFields";
import { fieldStyles, SheetActions } from "@/components/fields";
import type { Task, TaskPlanning } from "@/lib/data";
import { uid } from "@/lib/helpers";
import { personalKinds, personalNeedsDate, type PersonalItem, type PersonalKind, type PersonalNote } from "@/lib/personal";
import { useStore } from "@/lib/store";
import { emptyPlanning } from "@/lib/task-automation";

function PersonalField({ label, value, onChange, maxLength = 160, multiline = false }: {
  label: string; value: string; onChange: (value: string) => void; maxLength?: number; multiline?: boolean;
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={maxLength}
        multiline={multiline} style={[fieldStyles.input, multiline && fieldStyles.multiline]} />
    </>
  );
}

export function PersonalItemEditor({ item, task, onClose }: {
  item?: PersonalItem; task?: Task; onClose: () => void;
}) {
  const { dispatch } = useStore();
  const [taskId] = useState(() => task?.id ?? uid("t"));
  const [kind, setKind] = useState<PersonalKind>(item?.kind ?? "appointment");
  const [title, setTitle] = useState(task?.title ?? "");
  const [person, setPerson] = useState(item?.person ?? "");
  const [details, setDetails] = useState(item?.details ?? "");
  const [planning, setPlanning] = useState<TaskPlanning>(task?.automation ?? emptyPlanning);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const timing = useTaskTiming(task);

  function selectKind(nextKind: PersonalKind) {
    if (!task && nextKind === "routine" && !planning.repeat) setPlanning({ ...planning, repeat: "weekly" });
    if (!task && kind === "routine" && nextKind !== "routine") setPlanning({ ...planning, repeat: null });
    setKind(nextKind);
  }

  async function save() {
    setError("");
    if (!title.trim()) {
      setError("Enter a name.");
      return;
    }
    const value = timing.read();
    if (!value) return;
    if (personalNeedsDate(kind) && !value.dueDate && !task?.scheduledFor) {
      setError("Choose a date for this item.");
      return;
    }
    const saved = await dispatch({ type: "save-personal-item", item: { taskId, kind, person, details }, title, timing: value, planning });
    if (saved) onClose();
    else setError("Couldn’t save this item. Try again.");
  }

  async function remove() {
    if (await dispatch({ type: "delete-task", id: taskId })) onClose();
    else setError("Couldn’t remove this item. Try again.");
  }

  return (
    <FormModal open title="Personal" heading={removing ? "Remove personal item?" : task ? "Edit personal item" : "Add personal item"} onClose={onClose}>
      {removing ? (
        <>
          <Text style={fieldStyles.hint}>Remove “{task?.title}” from Personal and Calendar?</Text>
          <SheetActions confirmLabel="Remove item" onCancel={() => { setRemoving(false); setError(""); }} onConfirm={remove} />
        </>
      ) : (
        <>
          <Text style={fieldStyles.label}>Item type</Text>
          <FilterChoices label="Item type" choices={personalKinds} value={kind} onChange={selectKind} />
          <PersonalField label="Name" value={title} onChange={setTitle} />
          <PersonalField label="Person (optional)" value={person} onChange={setPerson} />
          <TaskTimingFields {...timing.fields} dateLabel={personalNeedsDate(kind) ? "Date" : "Due date"} />
          <Text style={fieldStyles.hint}>Dated items appear in Calendar. You can set a start time after saving.</Text>
          <TaskPlanningFields planning={planning} onChange={setPlanning} hasSchedule={Boolean(task?.scheduledFor)}
            hasDeadline={Boolean(timing.fields.draft.dueDate.trim())} initiallyOpen />
          <PersonalField label="Details (optional)" value={details} onChange={setDetails} maxLength={6000} multiline />
          <SheetActions confirmLabel="Save item" onCancel={onClose} onConfirm={save} />
          {task ? <Pressable accessibilityRole="button" onPress={() => { setRemoving(true); setError(""); }}>
            <Text style={fieldStyles.hint}>Remove item</Text>
          </Pressable> : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
    </FormModal>
  );
}

export function PersonalNoteEditor({ note, onClose }: { note?: PersonalNote; onClose: () => void }) {
  const { dispatch } = useStore();
  const [id] = useState(() => note?.id ?? uid("personal-note"));
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!title.trim()) {
      setError("Enter a note title.");
      return;
    }
    if (await dispatch({ type: "save-personal-note", note: { id, title, body } })) onClose();
    else setError("Couldn’t save this note. Try again.");
  }

  async function remove() {
    if (await dispatch({ type: "delete-personal-note", id })) onClose();
    else setError("Couldn’t remove this note. Try again.");
  }

  return (
    <FormModal open title="Personal" heading={removing ? "Remove personal note?" : note ? "Edit personal note" : "Add personal note"} onClose={onClose}>
      {removing ? (
        <>
          <Text style={fieldStyles.hint}>Remove “{note?.title}” from your notes?</Text>
          <SheetActions confirmLabel="Remove note" onCancel={() => { setRemoving(false); setError(""); }} onConfirm={remove} />
        </>
      ) : (
        <>
          <PersonalField label="Note title" value={title} onChange={setTitle} />
          <PersonalField label="Note" value={body} onChange={setBody} maxLength={10000} multiline />
          <SheetActions confirmLabel="Save note" onCancel={onClose} onConfirm={save} />
          {note ? <Pressable accessibilityRole="button" onPress={() => { setRemoving(true); setError(""); }}>
            <Text style={fieldStyles.hint}>Remove note</Text>
          </Pressable> : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
    </FormModal>
  );
}
