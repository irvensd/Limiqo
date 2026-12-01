import { useState } from "react";
import { Pressable, Text, TextInput } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import { emptyNutrients, mealSlots, nutrients, readMeal, readNutrients, type Meal, type Nutrients } from "@/lib/nutrition";
import { uid } from "@/lib/helpers";
import { useStore } from "@/lib/store";

type NutrientDraft = Record<keyof Nutrients, string>;

function draftFrom(amounts: Nutrients): NutrientDraft {
  return {
    calories: amounts.calories?.toString() ?? "",
    protein: amounts.protein?.toString() ?? "",
    carbs: amounts.carbs?.toString() ?? "",
    fat: amounts.fat?.toString() ?? "",
  };
}

function readDraft(fields: NutrientDraft): Nutrients {
  const values = Object.fromEntries(nutrients.map(({ key }) => {
    const value = fields[key].trim();
    return [key, !value ? null : /^\d+$/.test(value) ? Number(value) : NaN];
  }));
  return readNutrients(values);
}

function NutrientFields({ values, onChange }: { values: NutrientDraft; onChange: (values: NutrientDraft) => void }) {
  return nutrients.map(({ key, title, unit }) => {
    const label = title + " (" + unit + ")";
    return (
      <Field key={key} label={label} value={values[key]} onChange={(value) => onChange({ ...values, [key]: value })} numeric maxLength={16} />
    );
  });
}

function Field({ label, value, onChange, numeric = false, multiline = false, placeholder, maxLength = 160 }: {
  label: string; value: string; onChange: (value: string) => void; numeric?: boolean;
  multiline?: boolean; placeholder?: string; maxLength?: number;
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} inputMode={numeric ? "numeric" : "text"}
        multiline={multiline} maxLength={maxLength} placeholder={placeholder} placeholderTextColor={colors.mutedForeground}
        style={[fieldStyles.input, multiline && fieldStyles.multiline]} />
    </>
  );
}

export function NutritionTargetsEditor({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [values, setValues] = useState(() => draftFrom(state.nutrition.targets));
  const [error, setError] = useState("");

  async function save() {
    try {
      if (await dispatch({ type: "set-nutrition-targets", targets: readDraft(values) })) onClose();
      else setError("Couldn’t save the targets. Try again.");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the targets.");
    }
  }

  return (
    <FormModal open title="Nutrition" heading="Daily targets" onClose={onClose}>
      <Text style={fieldStyles.hint}>Set the targets you want to track. Leave the rest blank.</Text>
      <NutrientFields values={values} onChange={setValues} />
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
      <SheetActions confirmLabel="Save targets" onCancel={onClose} onConfirm={save} />
    </FormModal>
  );
}

export function MealEditor({ meal, day, onClose, onSave }: {
  meal?: Meal; day: string; onClose: () => void; onSave: (date: string) => void;
}) {
  const { dispatch } = useStore();
  const [title, setTitle] = useState(meal?.title ?? "");
  const [date, setDate] = useState(meal?.date ?? day);
  const [slot, setSlot] = useState<Meal["slot"]>(meal?.slot ?? "dinner");
  const [ingredients, setIngredients] = useState(meal?.ingredients.join("\n") ?? "");
  const [values, setValues] = useState(() => draftFrom(meal?.nutrition ?? emptyNutrients()));
  const [showEstimates, setShowEstimates] = useState(() => nutrients.some(({ key }) => meal && meal.nutrition[key] !== null));
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    try {
      const next = readMeal({
        id: meal?.id ?? uid("meal"), title, date: date.trim(), slot,
        ingredients: ingredients.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean), nutrition: readDraft(values),
      });
      if (await dispatch({ type: "save-meal", meal: next })) onSave(next.date);
      else setError("Couldn’t save the meal. Try again.");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the meal.");
    }
  }

  return (
    <FormModal open title="Meal plan" heading={removing ? "Remove meal?" : meal ? "Edit meal" : "Add meal"} onClose={onClose}>
      {removing && meal ? (
        <>
          <Text style={fieldStyles.hint}>Remove {meal.title} and update this week’s grocery list.</Text>
          <SheetActions confirmLabel="Remove meal" onCancel={() => setRemoving(false)} onConfirm={async () => {
            if (await dispatch({ type: "delete-meal", id: meal.id })) onClose();
          }} />
        </>
      ) : (
        <>
          <Field label="Meal name" value={title} onChange={setTitle} />
          <Field label="Meal date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" maxLength={10} />
          <Text style={fieldStyles.label}>Meal type</Text>
          <FilterChoices label="Meal type" choices={mealSlots} value={slot} onChange={setSlot} />
          <Field label="Ingredients (one per line)" value={ingredients} onChange={setIngredients}
            placeholder={"Brown rice\nBell pepper"} multiline maxLength={5000} />
          <Pressable accessibilityRole="button" aria-expanded={showEstimates} onPress={() => setShowEstimates(!showEstimates)}
            style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
            <Text style={fieldStyles.hint}>Nutrition estimates (optional)</Text>
          </Pressable>
          {showEstimates ? <NutrientFields values={values} onChange={setValues} /> : null}
          {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
          <SheetActions confirmLabel="Save meal" onCancel={onClose} onConfirm={save} />
          {meal ? (
            <Pressable accessibilityRole="button" onPress={() => { setError(""); setRemoving(true); }}>
              <Text style={fieldStyles.hint}>Remove meal</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </FormModal>
  );
}
