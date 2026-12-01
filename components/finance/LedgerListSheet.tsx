import { useState } from "react";
import { Text, TextInput } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { transactionKinds } from "@/components/finance/TransactionSheet";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import { formatMoney, parseBalance, type Account, type Category, type TransactionKind } from "@/lib/finance/ledger";
import { uid } from "@/lib/helpers";
import { isDateKey } from "@/lib/task-timing";
import MoneyInput from "./MoneyInput";

export type LedgerListEditor = { type: "account"; entry?: Account } | { type: "category"; entry?: Category };

const cashChoices = [{ value: "cash", title: "Include in forecast" }, { value: "asset", title: "Net worth only" }] as const;

export default function LedgerListSheet({ editor, today, onClose, onSave }: {
  editor: LedgerListEditor;
  today: string;
  onClose: () => void;
  onSave: (item: Account, kind: TransactionKind) => Promise<void>;
}) {
  const [name, setName] = useState(editor.entry?.name ?? "");
  const [kind, setKind] = useState<TransactionKind>((editor.type === "category" && editor.entry?.kind) || "expense");
  const account = editor.type === "account" ? editor.entry : undefined;
  const [amount, setAmount] = useState(account?.balance ? formatMoney(account.balance.amountCents).replace(/[$,]/g, "") : "");
  const [date, setDate] = useState(account?.balance?.date ?? today);
  const [cash, setCash] = useState<"cash" | "asset">(account?.cashFlow === false ? "asset" : "cash");
  const [error, setError] = useState("");
  const label = editor.type === "account" ? "Account name" : "Category name";

  async function save() {
    if (!name.trim()) return setError(editor.type === "account" ? "Enter an account name." : "Enter a category name.");
    const item: Account = { id: editor.entry?.id ?? uid(editor.type), name: name.trim() };
    if (editor.type === "account") {
      item.cashFlow = cash === "cash";
      if (amount.trim()) {
        const amountCents = parseBalance(amount);
        if (amountCents === null || !isDateKey(date.trim()) || date.trim() > today) {
          return setError("Enter a valid USD amount and a date on or before today (YYYY-MM-DD).");
        }
        item.balance = { amountCents, date: date.trim() };
      }
    }
    try {
      await onSave(item, kind);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t save this change.");
    }
  }

  return (
    <FormModal open title="Finance" heading={(editor.entry ? editor.type === "account" ? "Edit " : "Rename " : "Add ") + editor.type} onClose={onClose}>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={name} onChangeText={setName} maxLength={120}
        placeholder={editor.type === "account" ? "e.g. Checking" : "e.g. Utilities"}
        placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
      {editor.type === "category" && !editor.entry ? (
        <>
          <Text style={fieldStyles.label}>Category type</Text>
          <FilterChoices label="Category type" choices={transactionKinds} value={kind} onChange={setKind} />
        </>
      ) : null}
      {editor.type === "account" ? (
        <>
          <MoneyInput label="Closing balance (USD)" value={amount} onChange={setAmount} signed />
          <Text style={fieldStyles.label}>Balance date (YYYY-MM-DD)</Text>
          <TextInput accessibilityLabel="Balance date" value={date} onChangeText={setDate} maxLength={10} style={fieldStyles.input} />
          <Text style={fieldStyles.hint}>Enter the balance at the end of that date. Later transactions update it. Leave the balance blank to start from recorded activity.</Text>
          <Text style={fieldStyles.label}>Cash forecast</Text>
          <FilterChoices label="Cash forecast" choices={cashChoices} value={cash} onChange={setCash} />
        </>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
      <SheetActions confirmLabel={editor.entry ? "Save changes" : "Save " + editor.type} onCancel={onClose} onConfirm={save} />
    </FormModal>
  );
}
