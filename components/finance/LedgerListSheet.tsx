import { useState } from "react";
import { Text, TextInput } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { transactionKinds } from "@/components/finance/TransactionSheet";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import type { Account, Category, TransactionKind } from "@/lib/finance/ledger";
import { uid } from "@/lib/helpers";

export type LedgerListEditor = { type: "account"; entry?: Account } | { type: "category"; entry?: Category };

export default function LedgerListSheet({ editor, onClose, onSave }: {
  editor: LedgerListEditor;
  onClose: () => void;
  onSave: (item: Account, kind: TransactionKind) => Promise<void>;
}) {
  const [name, setName] = useState(editor.entry?.name ?? "");
  const [kind, setKind] = useState<TransactionKind>((editor.type === "category" && editor.entry?.kind) || "expense");
  const [error, setError] = useState("");
  const label = editor.type === "account" ? "Account name" : "Category name";

  async function save() {
    if (!name.trim()) return setError(editor.type === "account" ? "Enter an account name." : "Enter a category name.");
    try {
      await onSave({ id: editor.entry?.id ?? uid(editor.type), name: name.trim() }, kind);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t save this change.");
    }
  }

  return (
    <FormModal open title="Finance" heading={(editor.entry ? "Rename " : "Add ") + editor.type} onClose={onClose}>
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
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
      <SheetActions confirmLabel={editor.entry ? "Save changes" : "Save " + editor.type} onCancel={onClose} onConfirm={save} />
    </FormModal>
  );
}
