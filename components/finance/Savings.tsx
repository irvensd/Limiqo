import { useState } from "react";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import { formatMoney, parseCents, type FinanceLedger, type SavingsGoal } from "@/lib/finance/ledger";
import { netWorth } from "@/lib/finance/positions";
import { uid } from "@/lib/helpers";
import MoneyInput from "./MoneyInput";
import { financeStyles as styles } from "./styles";

const goalTypes = [{ value: "savings", title: "Savings goal" }, { value: "emergency", title: "Emergency fund" }] as const;

export default function Savings({ ledger, today, onChange, onAccounts }: {
  ledger: FinanceLedger;
  today: string;
  onChange: (change: (book: FinanceLedger) => FinanceLedger) => Promise<void>;
  onAccounts: () => void;
}) {
  const [editor, setEditor] = useState<SavingsGoal | "new" | null>(null);
  const worth = netWorth(ledger, today);

  return (
    <View style={styles.content}>
      <View style={styles.panel}>
        <SectionLabel>Net worth · USD</SectionLabel>
        <Text accessibilityLabel={"Net worth " + formatMoney(worth.net)} style={styles.headline}>{formatMoney(worth.net)}</Text>
        <View style={styles.columns}>
          <View style={styles.metric}>
            <Text style={styles.detail}>Assets</Text>
            <Text style={styles.value}>{formatMoney(worth.assets)}</Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.detail}>Debts and negative balances</Text>
            <Text style={styles.value}>{formatMoney(worth.liabilities)}</Text>
          </View>
        </View>
        <ActionChip label="Manage account balances" onPress={onAccounts} />
      </View>
      <View style={styles.header}>
        <SectionLabel>Savings goals</SectionLabel>
        <PrimaryButton label="Add savings goal" onPress={() => setEditor("new")} />
      </View>
      <Text style={styles.detail}>Update how much you’ve set aside for a goal. Your money stays counted in its account balance.</Text>
      {ledger.savingsGoals.map((goal) => {
        const percent = Math.min(100, Math.floor(goal.savedCents / goal.targetCents * 100));
        return (
          <Pressable key={goal.id} accessibilityRole="button" accessibilityLabel={"Edit savings goal " + goal.name}
            style={styles.panel} onPress={() => setEditor(goal)}>
            <View style={styles.header}>
              <Text style={styles.heading}>{goal.name}</Text>
              <PencilSimple size={16} color={colors.mutedForeground} />
            </View>
            {goal.emergency ? <Text style={styles.detail}>Emergency fund</Text> : null}
            <View accessibilityRole="progressbar" accessibilityLabel={goal.name + " progress"}
              accessibilityValue={{ min: 0, max: 100, now: percent }} style={progress.track}>
              <View style={[progress.fill, { width: `${percent}%` }]} />
            </View>
            <Text style={styles.detail}>{formatMoney(goal.savedCents)} of {formatMoney(goal.targetCents)} · {percent}%</Text>
          </Pressable>
        );
      })}
      {editor ? <GoalEditor goal={editor === "new" ? undefined : editor} onClose={() => setEditor(null)}
        onSave={(goal) => onChange((book) => ({ ...book, savingsGoals: editor === "new"
          ? [...book.savingsGoals, goal] : book.savingsGoals.map((item) => item.id === goal.id ? goal : item) }))}
        onRemove={(id) => onChange((book) => ({ ...book, savingsGoals: book.savingsGoals.filter((goal) => goal.id !== id) }))} /> : null}
    </View>
  );
}

function GoalEditor({ goal, onClose, onSave, onRemove }: {
  goal?: SavingsGoal;
  onClose: () => void;
  onSave: (goal: SavingsGoal) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(goal ? formatMoney(goal.targetCents).replace(/[$,]/g, "") : "");
  const [saved, setSaved] = useState(goal ? formatMoney(goal.savedCents).replace(/[$,]/g, "") : "0");
  const [kind, setKind] = useState<"savings" | "emergency">(goal?.emergency ? "emergency" : "savings");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const targetCents = parseCents(target);
    const savedCents = parseCents(saved, true);
    if (!name.trim() || targetCents === null || savedCents === null) return setError("Enter a name, a positive target, and the amount saved.");
    try {
      await onSave({ id: goal?.id ?? uid("savings"), name: name.trim(), targetCents, savedCents, emergency: kind === "emergency" });
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save this goal.");
    }
  }

  return (
    <FormModal open title="Finance" heading={removing ? "Remove this goal?" : goal ? "Edit savings goal" : "Add savings goal"} onClose={onClose}>
      {removing && goal ? (
        <>
          <Text style={styles.detail}>{goal.name} will be removed from savings goals.</Text>
          <SheetActions confirmLabel="Remove goal" onCancel={() => setRemoving(false)} onConfirm={async () => {
            try { await onRemove(goal.id); onClose(); } catch { setError("Couldn’t remove this goal."); }
          }} />
        </>
      ) : (
        <>
          <FilterChoices label="Goal type" choices={goalTypes} value={kind} onChange={setKind} />
          <Text style={fieldStyles.label}>Goal name</Text>
          <TextInput accessibilityLabel="Goal name" value={name} onChangeText={setName} maxLength={120} style={fieldStyles.input} />
          <MoneyInput label="Target amount (USD)" value={target} onChange={setTarget} />
          <MoneyInput label="Saved so far (USD)" value={saved} onChange={setSaved} />
          <SheetActions confirmLabel="Save goal" onCancel={onClose} onConfirm={save} />
          {goal ? <ActionChip label="Remove savings goal" onPress={() => { setError(""); setRemoving(true); }} /> : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={styles.alert}>{error}</Text> : null}
    </FormModal>
  );
}

const progress = StyleSheet.create({
  track: { height: 7, borderRadius: 4, backgroundColor: colors.secondary, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.primary },
});
