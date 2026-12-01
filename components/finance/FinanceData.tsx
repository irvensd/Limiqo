import { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { readFinanceBackup, writeFinanceBackup, type FinanceRestore } from "@/lib/finance/backup";
import { financeBackupCipher } from "@/lib/finance/backup-crypto";
import { exportTransactions, previewTransactions, type CsvPreview } from "@/lib/finance/csv";
import { maxFinanceFileBytes, pickFinanceFile, saveFinanceFile } from "@/lib/finance/files";
import { formatMoney, type FinanceLedger } from "@/lib/finance/ledger";
import { uid } from "@/lib/helpers";
import { financeStyles as styles } from "./styles";

type Dialog =
  | { type: "csv"; preview: CsvPreview; source: FinanceLedger }
  | { type: "backup" }
  | { type: "unlock"; raw: string }
  | { type: "restore"; backup: FinanceRestore; source: FinanceLedger };

const sample = "date,title,type,amount,account,category\r\n2026-12-01,Groceries,expense,25.50,Cash,Groceries\r\n";
const transactionCount = (count: number) => count === 1 ? "1 transaction" : count + " transactions";

export default function FinanceData({ ledger, today, onChange }: {
  ledger: FinanceLedger;
  today: string;
  onChange: (change: (book: FinanceLedger) => FinanceLedger) => Promise<void>;
}) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);

  function close() {
    if (busy.current) return;
    setDialog(null);
    setPassphrase("");
    setConfirmation("");
    setError("");
  }

  async function run(operation: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setError("");
    setMessage("");
    try {
      await operation();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t complete this action.");
    } finally {
      busy.current = false;
    }
  }

  async function chooseFile(type: "csv" | "backup") {
    await run(async () => {
      const raw = await pickFinanceFile();
      if (raw === null) return;
      setDialog(type === "csv"
        ? { type: "csv", preview: previewTransactions(raw, ledger, uid), source: ledger }
        : { type: "unlock", raw });
    });
  }

  async function saveBackup() {
    if (passphrase.length < 12) return setError("Use at least 12 characters for your backup passphrase.");
    if (passphrase !== confirmation) return setError("The backup passphrases must match.");
    await run(async () => {
      const raw = await writeFinanceBackup(ledger, today, await financeBackupCipher(passphrase));
      // The backup envelope uses ASCII only.
      if (raw.length > maxFinanceFileBytes) throw new Error("This encrypted backup exceeds the 10 MB restore limit.");
      await saveFinanceFile("limiqo-finance-" + today + ".json", raw, "application/json");
      setPassphrase("");
      setConfirmation("");
      setDialog(null);
    });
  }

  async function unlockBackup(raw: string) {
    if (!passphrase) return setError("Enter this backup’s passphrase.");
    await run(async () => {
      const backup = await readFinanceBackup(raw, (salt) => financeBackupCipher(passphrase, salt));
      setPassphrase("");
      setDialog({ type: "restore", backup, source: ledger });
    });
  }

  async function confirmImport(pending: Extract<Dialog, { type: "csv" | "restore" }>) {
    await run(async () => {
      await onChange((book) => {
        if (book !== pending.source) throw new Error("Finance changed while this file was open. Preview the file again.");
        if (pending.type === "restore") return pending.backup.ledger;
        const { transactions, accounts, categories } = pending.preview;
        return { ...book, transactions: [...transactions, ...book.transactions], accounts, categories };
      });
      setDialog(null);
      setMessage(pending.type === "restore" ? "Finance restored. Backup totals verified."
        : "Imported " + transactionCount(pending.preview.transactions.length) + ".");
    });
  }

  return (
    <View style={styles.content}>
      <View style={styles.panel}>
        <SectionLabel>Transaction CSV</SectionLabel>
        <Text style={styles.detail}>Preview new transactions, duplicates, and rows with errors before importing. CSV files contain readable transaction details.</Text>
        <View style={styles.columns}>
          <PrimaryButton label="Choose CSV file" showPlus={false} onPress={() => void chooseFile("csv")} />
          <ActionChip label="Export transactions CSV" onPress={() => void run(() =>
            saveFinanceFile("limiqo-transactions-" + today + ".csv", exportTransactions(ledger), "text/csv"))} />
          <ActionChip label="Download CSV template" onPress={() => void run(() =>
            saveFinanceFile("limiqo-transaction-template.csv", sample, "text/csv"))} />
        </View>
      </View>
      <View style={styles.panel}>
        <SectionLabel>Encrypted Finance backup</SectionLabel>
        <Text style={styles.detail}>Save a copy of your whole Finance ledger. You’ll need its backup passphrase to restore it on any device.</Text>
        <View style={styles.columns}>
          <PrimaryButton label="Create Finance backup" showPlus={false} onPress={() => {
            setError("");
            setDialog({ type: "backup" });
          }} />
          <ActionChip label="Choose Finance backup" onPress={() => void chooseFile("backup")} />
        </View>
      </View>
      {message && !dialog ? <Text accessibilityLiveRegion="polite" style={styles.detail}>{message}</Text> : null}
      {!dialog && error ? <Text accessibilityRole="alert" style={styles.alert}>{error}</Text> : null}
      {dialog ? (
        <FormModal open title="Finance" heading={dialog.type === "csv" ? "Preview CSV import"
          : dialog.type === "backup" ? "Create encrypted backup"
          : dialog.type === "unlock" ? "Unlock backup" : "Review Finance restore"} onClose={close}>
          {dialog.type === "csv" ? (
            <>
              <CsvDetails preview={dialog.preview} />
              {dialog.preview.transactions.length ? <SheetActions confirmLabel={"Import " + transactionCount(dialog.preview.transactions.length)}
                onCancel={close} onConfirm={() => confirmImport(dialog)} /> : <ActionChip label="Close preview" onPress={close} />}
            </>
          ) : dialog.type === "restore" ? (
            <>
              <RestoreDetails backup={dialog.backup} />
              <SheetActions confirmLabel="Replace Finance ledger" onCancel={close} onConfirm={() => confirmImport(dialog)} />
            </>
          ) : (
            <>
              <Text style={fieldStyles.label}>Backup passphrase</Text>
              <TextInput accessibilityLabel="Backup passphrase" value={passphrase} onChangeText={setPassphrase}
                secureTextEntry autoCapitalize="none" autoCorrect={false} style={fieldStyles.input} />
              {dialog.type === "backup" ? (
                <>
                  <Text style={fieldStyles.label}>Confirm backup passphrase</Text>
                  <TextInput accessibilityLabel="Confirm backup passphrase" value={confirmation} onChangeText={setConfirmation}
                    secureTextEntry autoCapitalize="none" autoCorrect={false} style={fieldStyles.input} />
                  <Text style={fieldStyles.hint}>Use at least 12 characters and keep this passphrase somewhere safe.</Text>
                </>
              ) : null}
              <SheetActions confirmLabel={dialog.type === "backup" ? "Save encrypted backup" : "Preview restore"}
                onCancel={close} onConfirm={() => dialog.type === "backup" ? saveBackup() : unlockBackup(dialog.raw)} />
            </>
          )}
          {error ? <Text accessibilityRole="alert" style={styles.alert}>{error}</Text> : null}
        </FormModal>
      ) : null}
    </View>
  );
}

function CsvDetails({ preview }: { preview: CsvPreview }) {
  return (
    <View style={styles.panel}>
      <Text style={styles.heading}>{preview.transactions.length} ready · {preview.duplicates} {preview.duplicates === 1 ? "duplicate" : "duplicates"} · {preview.errors.length} invalid</Text>
      <Text style={styles.detail}>Income {formatMoney(preview.income)} · Expenses {formatMoney(preview.expenses)}</Text>
      {preview.newAccounts || preview.newCategories ? (
        <Text style={styles.detail}>Creates {preview.newAccounts} accounts and {preview.newCategories} categories.</Text>
      ) : null}
      {preview.duplicates || preview.errors.length ? <Text style={styles.detail}>Duplicate and invalid rows will be skipped.</Text> : null}
      {preview.errors.slice(0, 5).map(({ row, message }) => <Text key={row} style={styles.alert}>Row {row} · {message}</Text>)}
      {preview.transactions.slice(0, 5).map((item) => (
        <View key={item.id} style={styles.row}>
          <View style={styles.rowMain}>
            <Text style={styles.heading}>{item.title}</Text>
            <Text style={styles.detail}>{item.date} · {item.kind === "income" ? "Income" : "Expense"}</Text>
          </View>
          <Text style={styles.value}>{formatMoney(item.amountCents)}</Text>
        </View>
      ))}
      {preview.transactions.length > 5 ? <Text style={styles.detail}>Showing the first 5 rows.</Text> : null}
    </View>
  );
}

function RestoreDetails({ backup: { date, totals } }: { backup: FinanceRestore }) {
  return (
    <View style={styles.panel}>
      <Text style={styles.heading}>Backup from {date}</Text>
      <Text style={styles.detail}>{totals.transactions} transactions · {totals.accounts} accounts · {totals.categories} categories</Text>
      <Text style={styles.detail}>{totals.schedules} schedules · {totals.debts} debts · {totals.goals} savings goals · {totals.budgets} budgets</Text>
      <Text style={styles.value}>Income {formatMoney(BigInt(totals.income))} · Expenses {formatMoney(BigInt(totals.expenses))}</Text>
      <Text style={styles.detail}>Net worth {formatMoney(BigInt(totals.netWorth))} · Savings progress {formatMoney(BigInt(totals.savings))}</Text>
      <Text style={styles.alert}>This will replace the entire Finance ledger on this device. Save a backup of your current ledger first if you want to keep it.</Text>
    </View>
  );
}
