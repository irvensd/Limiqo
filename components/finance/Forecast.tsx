import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { formatMoney, parseCents, type Budget, type FinanceLedger } from "@/lib/finance/ledger";
import { cashForecast, monthlyBudgets } from "@/lib/finance/positions";
import { formatCalendarDay } from "@/lib/schedule";
import MoneyInput from "./MoneyInput";
import { financeStyles as styles } from "./styles";

const shortDay = (date: string) => formatCalendarDay(date, { month: "short", day: "numeric" });

export default function Forecast({ ledger, today, onChange }: {
  ledger: FinanceLedger;
  today: string;
  onChange: (change: (book: FinanceLedger) => FinanceLedger) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Budget | "new" | null>(null);
  const forecast = cashForecast(ledger, today);
  const budgets = monthlyBudgets(ledger, today);
  const categories = ledger.categories.filter(({ kind }) => kind === "expense");
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const choices = (editing && editing !== "new" ? categories.filter(({ id }) => id === editing.id)
    : categories.filter(({ id }) => !ledger.budgets.some((budget) => budget.id === id)))
    .map(({ id, name }) => ({ value: id, title: name }));

  return (
    <View style={styles.content}>
      <View style={styles.panel}>
        <SectionLabel>30-day cash forecast</SectionLabel>
        {forecast.cashAccounts ? (
          <>
            <Text accessibilityLabel={"Projected balance " + formatMoney(forecast.projected)} style={styles.headline}>
              {formatMoney(forecast.projected)}
            </Text>
            <Text style={styles.detail}>Projected by {shortDay(forecast.through)} · {formatMoney(forecast.starting)} available today</Text>
            {forecast.firstShortfall ? <Text style={styles.alert}>
              Projected shortfall of {formatMoney(-forecast.firstShortfall.balance)} on {shortDay(forecast.firstShortfall.date)}.
            </Text> : null}
            <Text style={styles.detail}>Uses cash accounts, dated transactions, expected paychecks and unpaid bills. Overdue bills are included today.</Text>
          </>
        ) : <Text style={styles.detail}>Include an account in the cash forecast from Accounts.</Text>}
      </View>
      {forecast.timeline.length ? (
        <View style={styles.panel}>
          <SectionLabel>Expected activity</SectionLabel>
          {forecast.timeline.map((day) => (
            <View key={day.date} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.heading}>{shortDay(day.date)}</Text>
                <Text style={styles.detail}>In {formatMoney(day.income)} · Out {formatMoney(day.expenses)}</Text>
              </View>
              <Text style={day.balance < 0n ? styles.alert : styles.value}>{formatMoney(day.balance)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.header}>
        <SectionLabel>{formatCalendarDay(today, { month: "long" }) + " budgets"}</SectionLabel>
        {choices.length && !editing ? <PrimaryButton label="Add budget" onPress={() => setEditing("new")} /> : null}
      </View>
      {budgets.length ? budgets.map((budget) => (
        <Pressable key={budget.id} accessibilityRole="button" accessibilityLabel={"Edit budget " + names.get(budget.id)}
          style={styles.panel} onPress={() => setEditing({ id: budget.id, limitCents: Number(budget.limit) })}>
          <Text style={styles.heading}>{names.get(budget.id)}</Text>
          <Text style={styles.value}>{formatMoney(budget.spent)} spent · {formatMoney(budget.limit)} monthly limit</Text>
          <Text style={budget.remaining < 0n ? styles.alert : styles.detail}>
            {budget.remaining < 0n ? formatMoney(-budget.remaining) + " over budget" : formatMoney(budget.remaining) + " left"}
          </Text>
          <Text style={budget.projectedRemaining < 0n ? styles.alert : styles.detail}>
            {budget.projectedRemaining < 0n ? formatMoney(-budget.projectedRemaining) + " projected over budget"
              : formatMoney(budget.projected) + " projected spending"}
          </Text>
        </Pressable>
      )) : <Text style={styles.detail}>Set a monthly spending limit for a category to see what’s left and what’s expected.</Text>}
      {editing ? (
        <BudgetEditor budget={editing === "new" ? undefined : editing} choices={choices} onClose={() => setEditing(null)}
          onSave={(budget) => onChange((book) => ({ ...book, budgets: [...book.budgets.filter(({ id }) => id !== budget.id), budget] }))}
          onRemove={(id) => onChange((book) => ({ ...book, budgets: book.budgets.filter((item) => item.id !== id) }))} />
      ) : null}
    </View>
  );
}

function BudgetEditor({ budget, choices, onSave, onRemove, onClose }: {
  budget?: Budget;
  choices: { value: string; title: string }[];
  onSave: (budget: Budget) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [category, setCategory] = useState(budget?.id ?? choices[0]?.value ?? "");
  const [amount, setAmount] = useState(budget ? formatMoney(budget.limitCents).replace(/[$,]/g, "") : "");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);

  async function save() {
    const limitCents = parseCents(amount);
    if (!category || limitCents === null) return setError("Choose a category and enter a positive monthly limit.");
    try { await onSave({ id: category, limitCents }); onClose(); } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the budget.");
    }
  }

  return (
    <FormModal open title="Finance" heading={removing ? "Remove this budget?" : budget ? "Edit budget" : "Add budget"} onClose={onClose}>
      {removing && budget ? (
        <>
          <Text style={styles.detail}>Remove the monthly limit for {choices[0]?.title}.</Text>
          <SheetActions confirmLabel="Remove budget" onCancel={() => setRemoving(false)} onConfirm={async () => {
            try { await onRemove(budget.id); onClose(); } catch { setError("Couldn’t remove the budget."); }
          }} />
        </>
      ) : (
        <>
          <Text style={fieldStyles.label}>Expense category</Text>
          {budget ? <Text style={styles.heading}>{choices[0]?.title}</Text>
            : <FilterChoices label="Expense category" choices={choices} value={category} onChange={setCategory} />}
          <MoneyInput label="Monthly limit (USD)" value={amount} onChange={setAmount} />
          <SheetActions confirmLabel="Save budget" onCancel={onClose} onConfirm={save} />
          {budget ? <ActionChip label="Remove monthly budget" onPress={() => { setError(""); setRemoving(true); }} /> : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={styles.alert}>{error}</Text> : null}
    </FormModal>
  );
}
