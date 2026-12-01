import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import ConfirmSheet from "@/components/ConfirmSheet";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import { formatMoney, parseCents, type FinanceLedger, type Transaction, type TransactionKind } from "@/lib/finance/ledger";
import { uid } from "@/lib/helpers";
import { isDateKey } from "@/lib/task-timing";

export const transactionKinds = [{ value: "income", title: "Income" }, { value: "expense", title: "Expense" }] as const;

export default function TransactionSheet({ ledger, transaction, defaultDate, onSave, onDelete, onClose }: {
  ledger: FinanceLedger;
  transaction?: Transaction;
  defaultDate: string;
  onSave: (transaction: Transaction) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<TransactionKind>(transaction?.kind ?? "expense");
  const [title, setTitle] = useState(transaction?.title ?? "");
  const [amount, setAmount] = useState(transaction ? formatMoney(transaction.amountCents).replace(/[$,]/g, "") : "");
  const [date, setDate] = useState(transaction?.date ?? defaultDate);
  const [accountId, setAccountId] = useState(transaction?.accountId ?? ledger.accounts[0]?.id ?? "");
  const [chosenCategory, setCategory] = useState(transaction?.categoryId ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const categories = ledger.categories.filter((item) => item.kind === kind);
  const categoryId = categories.some((item) => item.id === chosenCategory) ? chosenCategory
    : categories.find((item) => item.id === ("other-" + kind))?.id ?? categories[0]?.id ?? "";

  async function save() {
    setError("");
    const amountCents = parseCents(amount);
    const dateKey = date.trim();
    if (!title.trim()) return setError("Enter a transaction name.");
    if (amountCents === null) return setError("Enter a positive USD amount with up to two decimal places.");
    if (!isDateKey(dateKey)) return setError("Enter a valid date in YYYY-MM-DD format.");
    if (!accountId || !categoryId) return setError("Choose an account and category.");
    try {
      await onSave({
        id: transaction?.id ?? uid("tx"), title: title.trim(), kind, amountCents, date: dateKey, accountId, categoryId,
        ...(transaction?.occurrence ? { occurrence: transaction.occurrence } : {}),
      });
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t save this transaction.");
    }
  }

  return (
    <>
      <FormModal open={!confirmDelete} title="Finance" heading={transaction ? "Edit transaction" : "Add transaction"} onClose={onClose}>
        {transaction?.occurrence
          ? <Text style={fieldStyles.hint}>{kind === "income" ? "Recorded paycheck" : "Recorded bill payment"}</Text>
          : <FilterChoices label="Transaction type" choices={transactionKinds} value={kind} onChange={setKind} />}
        <Text style={fieldStyles.label}>Transaction name</Text>
        <TextInput accessibilityLabel="Transaction name" value={title} onChangeText={setTitle} maxLength={120}
          placeholder={kind === "income" ? "e.g. Paycheck" : "e.g. Groceries"} placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
        <Text style={fieldStyles.label}>Amount (USD)</Text>
        <TextInput accessibilityLabel="Amount (USD)" value={amount} onChangeText={setAmount} inputMode="decimal" maxLength={17}
          placeholder="0.00" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
        <Text style={fieldStyles.label}>Transaction date</Text>
        <TextInput accessibilityLabel="Transaction date" value={date} onChangeText={setDate} maxLength={10}
          placeholder="YYYY-MM-DD" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
        <Text style={fieldStyles.label}>Account</Text>
        <FilterChoices label="Transaction account" choices={ledger.accounts.map((item) => ({ value: item.id, title: item.name }))}
          value={accountId} onChange={setAccountId} />
        <Text style={fieldStyles.label}>Category</Text>
        <FilterChoices label="Transaction category" choices={categories.map((item) => ({ value: item.id, title: item.name }))}
          value={categoryId} onChange={setCategory} />
        {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
        {transaction ? (
          <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} style={styles.delete}>
            <Text style={fieldStyles.hint}>Delete transaction</Text>
          </Pressable>
        ) : null}
        <SheetActions confirmLabel={transaction ? "Save changes" : "Save transaction"} onCancel={onClose} onConfirm={save} />
      </FormModal>
      {transaction ? <ConfirmSheet open={confirmDelete} kicker="Finance" heading="Delete this transaction?"
        body={transaction.occurrence ? "This entry will be removed from your ledger and its scheduled occurrence will reopen."
          : "This entry will be removed from your ledger and monthly totals."} confirmLabel="Delete transaction" destructive
        onClose={() => setConfirmDelete(false)} onConfirm={async () => {
          try {
            await onDelete(transaction.id);
            onClose();
          } catch (problem) {
            setError(problem instanceof Error ? problem.message : "Finance couldn’t delete this transaction.");
            setConfirmDelete(false);
          }
        }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  delete: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
});
