import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { readRoutine, readWeighIn, readWorkout, weightUnits, type Routine, type WeighIn, type Workout, type WeightUnit } from "@/lib/fitness";
import { uid } from "@/lib/helpers";
import type { Action } from "@/lib/planner";
import { useStore } from "@/lib/store";

export type FitnessEdit =
  | { type: "routine"; routine?: Routine }
  | { type: "workout"; routine?: Routine; workout?: Workout; taskId?: string; date?: string }
  | { type: "weight"; weighIn?: WeighIn };

function number(input: string, decimal = false) {
  const text = input.trim();
  return (decimal ? /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/ : /^\d+$/).test(text) ? Number(text.replace(",", ".")) : NaN;
}

function Field({ label, value, change, maxLength = 160, mode = "text", multiline = false }: {
  label: string; value: string; change: (value: string) => void; maxLength?: number;
  mode?: "text" | "numeric" | "decimal"; multiline?: boolean;
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={change} maxLength={maxLength}
        inputMode={mode} multiline={multiline} style={[fieldStyles.input, multiline && fieldStyles.multiline]} />
    </>
  );
}

export default function FitnessEditor({ editor, today, onClose, onSave }: {
  editor: FitnessEdit; today: string; onClose: () => void; onSave: () => void;
}) {
  const { dispatch } = useStore();
  const routine = editor.type === "routine" ? editor.routine : undefined;
  const workout = editor.type === "workout" ? editor.workout : undefined;
  const weighIn = editor.type === "weight" ? editor.weighIn : undefined;
  const id = routine?.id ?? workout?.id ?? weighIn?.id;
  const [name, setName] = useState(routine?.name ?? "");
  const [exercises, setExercises] = useState(routine?.exercises.join("\n") ?? "");
  const [goal, setGoal] = useState(routine?.weeklyGoal.toString() ?? "3");
  const [planned, setPlanned] = useState(routine?.plannedMinutes.toString() ?? "45");
  const [date, setDate] = useState(workout?.date ?? weighIn?.date ?? (editor.type === "workout" ? editor.date : undefined) ?? today);
  const [unit, setUnit] = useState<WeightUnit>(workout?.unit ?? weighIn?.unit ?? "lb");
  const [bodyWeight, setBodyWeight] = useState(weighIn?.weight.toString() ?? "");
  const [sets, setSets] = useState(() => workout?.sets.map((set) => ({
    id: uid("set"), exercise: set.exercise, reps: set.reps.toString(), weight: set.weight?.toString() ?? "",
  })) ?? (editor.type === "workout" ? editor.routine?.exercises ?? [""] : []).map((exercise) => ({
    id: uid("set"), exercise, reps: "", weight: "",
  })));
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const label = editor.type === "weight" ? "weigh-in" : editor.type;

  function changeSet(id: string, change: Partial<(typeof sets)[number]>) {
    setSets((current) => current.map((set) => set.id === id ? { ...set, ...change } : set));
  }

  async function persist(action: Action) {
    if (await dispatch(action)) onSave();
    else setError("Couldn’t save this change. Try again.");
  }

  async function save() {
    try {
      const dateKey = date.trim();
      if (editor.type !== "routine" && dateKey > today && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new Error("Use today’s date or an earlier date.");
      if (editor.type === "routine") {
        await persist({ type: "save-routine", routine: readRoutine({ id: id ?? uid("routine"), name,
          exercises: exercises.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
          weeklyGoal: number(goal), plannedMinutes: number(planned) }) });
      } else if (editor.type === "workout") {
        await persist({ type: "save-workout", workout: readWorkout({
          id: id ?? uid("workout"), routineId: workout?.routineId ?? editor.routine?.id ?? null,
          routineName: workout?.routineName ?? editor.routine?.name ?? "Workout", taskId: workout?.taskId ?? editor.taskId ?? null,
          date: dateKey, unit, sets: sets.map((set) => ({ exercise: set.exercise, reps: number(set.reps), weight: set.weight.trim() ? number(set.weight, true) : null })),
        }) });
      } else {
        await persist({ type: "save-weigh-in", weighIn: readWeighIn({ id: id ?? uid("weigh-in"), date: dateKey, unit, weight: number(bodyWeight, true) }) });
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save this change.");
    }
  }

  return (
    <FormModal open title="Fitness" heading={removing ? "Remove " + label + "?" : (id ? "Edit " : editor.type === "routine" ? "Add " : "Log ") + label} onClose={onClose}>
      {removing && id ? (
        <>
          <Text style={fieldStyles.hint}>{routine ? "Remove this routine from Fitness. Its workout history and Calendar tasks will stay available." : "Remove this entry from your history."}</Text>
          <SheetActions confirmLabel={"Remove " + label} onCancel={() => setRemoving(false)} onConfirm={() =>
            persist({ type: editor.type === "routine" ? "delete-routine" : editor.type === "workout" ? "delete-workout" : "delete-weigh-in", id })} />
        </>
      ) : (
        <>
          {editor.type === "routine" ? (
            <>
              <Field label="Routine name" value={name} change={setName} />
              <Field label="Exercises (one per line)" value={exercises} change={setExercises} maxLength={8100} multiline />
              <Field label="Weekly workout goal" value={goal} change={setGoal} mode="numeric" maxLength={1} />
              <Field label="Planned duration (minutes)" value={planned} change={setPlanned} mode="numeric" maxLength={4} />
            </>
          ) : (
            <>
              <Field label={editor.type === "workout" ? "Workout date" : "Weigh-in date"} value={date} change={setDate} maxLength={10} />
              <Text style={fieldStyles.label}>Weight unit</Text>
              <FilterChoices label="Weight unit" choices={weightUnits} value={unit} onChange={setUnit} />
              {editor.type === "weight" ? <Field label="Body weight" value={bodyWeight} change={setBodyWeight} mode="decimal" maxLength={12} /> : (
                <>
                  {sets.map((set, index) => (
                    <View key={set.id} style={{ marginTop: 16 }}>
                      <SectionLabel>{"Set " + (index + 1)}</SectionLabel>
                      <Field label={"Exercise " + (index + 1)} value={set.exercise} change={(exercise) => changeSet(set.id, { exercise })} />
                      <Field label={"Reps " + (index + 1)} value={set.reps} change={(reps) => changeSet(set.id, { reps })} mode="numeric" maxLength={3} />
                      <Field label={"Weight " + (index + 1) + " (optional)"} value={set.weight} change={(weight) => changeSet(set.id, { weight })} mode="decimal" maxLength={12} />
                      {sets.length > 1 ? <Pressable accessibilityRole="button" accessibilityLabel={"Remove set " + (index + 1)}
                        onPress={() => setSets((current) => current.filter(({ id }) => id !== set.id))}>
                        <Text style={fieldStyles.hint}>Remove set</Text>
                      </Pressable> : null}
                    </View>
                  ))}
                  <View style={{ marginTop: 12, alignSelf: "flex-start" }}>
                    <ActionChip label="Add set" onPress={() => setSets((current) => current.length >= 200 ? current : [
                      ...current, { id: uid("set"), exercise: current[current.length - 1]?.exercise ?? "", reps: "", weight: "" },
                    ])} />
                  </View>
                </>
              )}
            </>
          )}
          {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
          <SheetActions confirmLabel={"Save " + label} onCancel={onClose} onConfirm={save} />
          {id ? <Pressable accessibilityRole="button" onPress={() => { setError(""); setRemoving(true); }}>
            <Text style={fieldStyles.hint}>Remove {label}</Text>
          </Pressable> : null}
        </>
      )}
    </FormModal>
  );
}
