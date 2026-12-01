import { useState } from "react";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import ConfirmSheet from "@/components/ConfirmSheet";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { estimateDebtPayoff, monthlyDebtPayment, payoffHorizonMonths, type PayoffMethod } from "@/lib/finance/debt-payoff";
import { formatMoney, parseCents, type Debt, type FinanceLedger } from "@/lib/finance/ledger";
import { uid } from "@/lib/helpers";
import { formatCalendarDay } from "@/lib/schedule";

const methods = [
  { key: "snowball", title: "Snowball", description: "Smallest balance first" },
  { key: "avalanche", title: "Avalanche", description: "Highest APR first" },
] as const;

function decimal(cents: number) {
  return formatMoney(cents).replace(/[$,]/g, "");
}

export default function DebtPayoff({ ledger, today, onChange }: {
  ledger: FinanceLedger;
  today: string;
  onChange: (change: (ledger: FinanceLedger) => FinanceLedger) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Debt | "new" | null>(null);
  const [extra, setExtra] = useState<string | null>(null);
  const [error, setError] = useState("");
  const balance = ledger.debts.reduce((total, debt) => total + BigInt(debt.balanceCents), 0n);
  const monthly = monthlyDebtPayment(ledger.debts, ledger.extraPaymentCents);

  async function saveExtra() {
    if (extra === null) return;
    const extraPaymentCents = parseCents(extra, true);
    if (extraPaymentCents === null) return setError("Enter a USD amount with up to two decimal places.");
    try {
      await onChange((book) => ({ ...book, extraPaymentCents }));
      setExtra(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t update the payment.");
    }
  }

  function comparison(method: PayoffMethod, title: string, description: string) {
    const plan = estimateDebtPayoff(ledger.debts, ledger.extraPaymentCents, today, method);
    return (
      <View key={method} style={styles.plan}>
        <Text style={styles.heading}>{title}</Text>
        <Text style={styles.detail}>{description}</Text>
        {plan.paidOffBy && plan.interestCents !== null ? (
          <>
            <Text style={styles.detail}>Estimated payoff</Text>
            <Text style={styles.value}>{formatCalendarDay(plan.paidOffBy, { month: "long", year: "numeric" })}</Text>
            <Text style={styles.detail}>Total interest</Text>
            <Text style={styles.value} accessibilityLabel={title + " total interest " + formatMoney(plan.interestCents)}>
              {formatMoney(plan.interestCents)}
            </Text>
          </>
        ) : <Text style={styles.detail}>No payoff within {payoffHorizonMonths / 12} years at this payment.</Text>}
        {plan.firstTarget ? <Text style={styles.detail}>First priority · {plan.firstTarget}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <SectionLabel>Debts</SectionLabel>
        <PrimaryButton label="Add debt" onPress={() => setEditing("new")} />
      </View>
      {ledger.debts.length === 0 ? <Text style={styles.detail}>Add a balance, APR, and minimum payment to compare payoff plans.</Text> : null}
      {ledger.debts.map((debt) => (
        <Pressable key={debt.id} accessibilityRole="button" accessibilityLabel={"Edit debt " + debt.name}
          style={styles.row} onPress={() => setEditing(debt)}>
          <View style={styles.rowName}>
            <Text style={styles.heading}>{debt.name}</Text>
            <Text style={styles.detail}>{decimal(debt.aprBasisPoints)}% APR · {formatMoney(debt.minimumCents)} minimum</Text>
          </View>
          <Text style={styles.value}>{formatMoney(debt.balanceCents)}</Text>
          <PencilSimple size={16} color={colors.mutedForeground} />
        </Pressable>
      ))}
      {balance > 0n ? (
        <>
          <View style={styles.panel}>
            <SectionLabel>Payoff comparison</SectionLabel>
            <Text style={styles.value}>{formatMoney(balance)} outstanding</Text>
            <Text style={styles.detail}>{formatMoney(monthly)} total monthly payment · {formatMoney(ledger.extraPaymentCents)} extra</Text>
            <ActionChip label="Set extra payment" onPress={() => {
              setError("");
              setExtra(decimal(ledger.extraPaymentCents));
            }} />
          </View>
          <View style={styles.plans}>
            {methods.map(({ key, title, description }) => comparison(key, title, description))}
          </View>
          <Text style={styles.detail}>Estimates assume fixed APRs, monthly interest, and a constant payment starting next month. Freed minimum payments go to the next debt.</Text>
        </>
      ) : ledger.debts.length > 0 ? <Text style={styles.detail}>All tracked balances are paid off.</Text> : null}
      {extra !== null ? (
        <FormModal open title="Finance" heading="Extra monthly payment" onClose={() => setExtra(null)}>
          <Text style={fieldStyles.label}>Extra monthly payment (USD)</Text>
          <TextInput accessibilityLabel="Extra monthly payment (USD)" value={extra} onChangeText={setExtra}
            inputMode="decimal" maxLength={17} style={fieldStyles.input} />
          <Text style={fieldStyles.hint}>This amount is added to the total of your minimum payments in both estimates.</Text>
          {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
          <SheetActions confirmLabel="Update comparison" onCancel={() => setExtra(null)} onConfirm={saveExtra} />
        </FormModal>
      ) : null}
      {editing ? <DebtEditor debt={editing === "new" ? undefined : editing} onClose={() => setEditing(null)}
        onSave={(debt) => onChange((book) => ({ ...book, debts: editing === "new" ? [...book.debts, debt]
          : book.debts.map((item) => item.id === debt.id ? debt : item) }))}
        onRemove={(id) => onChange((book) => ({ ...book, debts: book.debts.filter((item) => item.id !== id) }))} /> : null}
    </View>
  );
}

function DebtEditor({ debt, onClose, onSave, onRemove }: {
  debt?: Debt;
  onClose: () => void;
  onSave: (debt: Debt) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(debt?.name ?? "");
  const [balance, setBalance] = useState(debt ? decimal(debt.balanceCents) : "");
  const [interest, setInterest] = useState(debt ? decimal(debt.aprBasisPoints) : "");
  const [minimum, setMinimum] = useState(debt ? decimal(debt.minimumCents) : "");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);

  async function save() {
    const balanceCents = parseCents(balance, true);
    const aprBasisPoints = parseCents(interest, true);
    const minimumCents = parseCents(minimum, true);
    if (!name.trim()) return setError("Enter a name for this debt.");
    if (balanceCents === null || minimumCents === null) return setError("Enter a balance and minimum payment in USD.");
    if (aprBasisPoints === null) return setError("Enter an APR with up to two decimal places.");
    try {
      await onSave({ id: debt?.id ?? uid("debt"), name: name.trim(), balanceCents, aprBasisPoints, minimumCents });
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t save this debt.");
    }
  }

  function numericInput(label: string, value: string, change: (value: string) => void) {
    return (
      <View>
        <Text style={fieldStyles.label}>{label}</Text>
        <TextInput accessibilityLabel={label} value={value} onChangeText={change} inputMode="decimal"
          maxLength={17} placeholder="0.00" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
      </View>
    );
  }

  return (
    <>
      <FormModal open={!confirm} title="Finance" heading={debt ? "Edit debt" : "Add debt"} onClose={onClose}>
        <Text style={fieldStyles.label}>Debt name</Text>
        <TextInput accessibilityLabel="Debt name" value={name} onChangeText={setName} maxLength={120}
          placeholder="e.g. Credit card" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
        {numericInput("Balance (USD)", balance, setBalance)}
        {numericInput("APR (%)", interest, setInterest)}
        {numericInput("Minimum monthly payment (USD)", minimum, setMinimum)}
        {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
        <SheetActions confirmLabel="Save debt" onCancel={onClose} onConfirm={save} />
        {debt ? <Pressable accessibilityRole="button" style={styles.remove} onPress={() => setConfirm(true)}>
          <Text style={fieldStyles.hint}>Remove tracked debt</Text>
        </Pressable> : null}
      </FormModal>
      {debt ? <ConfirmSheet open={confirm} kicker="Finance" heading="Remove this debt?"
        body="This removes the tracked balance from Finance and its payoff estimates."
        confirmLabel="Remove debt" destructive onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await onRemove(debt.id);
            onClose();
          } catch (problem) {
            setError(problem instanceof Error ? problem.message : "Finance couldn’t remove this debt.");
            setConfirm(false);
          }
        }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: 24, gap: 12 },
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  row: { minHeight: 52, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowName: { flex: 1, gap: 3 },
  panel: { marginTop: 12, gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  value: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  plans: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  plan: { flex: 1, minWidth: 136, gap: 5, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  remove: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
});
