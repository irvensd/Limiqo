import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { enableDeviceReminders, supportsDeviceReminders } from "@/lib/device-reminders";
import { formatMoney, parseCents, type FinanceCadence, type FinanceLedger, type FinanceSchedule, type TransactionKind } from "@/lib/finance/ledger";
import { syncFinanceReminderSnapshot } from "@/lib/finance/notifications";
import { financeCadences } from "@/lib/finance/schedules";
import type { FinanceSnapshot } from "@/lib/finance/vault";
import { uid } from "@/lib/helpers";
import { isDateKey } from "@/lib/task-timing";

const reminderChoices = [
  { value: "", title: "Off" },
  { value: "0", title: "On the day" },
  { value: "1", title: "1 day before" },
  { value: "3", title: "3 days before" },
  { value: "7", title: "1 week before" },
];

export type FinanceScheduleEditor = { kind: TransactionKind; schedule?: FinanceSchedule };

export default function FinanceScheduleSheet({ editor, snapshot, today, onSave, onClose }: {
  editor: FinanceScheduleEditor;
  snapshot: FinanceSnapshot;
  today: string;
  onSave: (item: FinanceSchedule) => Promise<void>;
  onClose: () => void;
}) {
  const ledger: FinanceLedger = snapshot.ledger;
  const { kind, schedule } = editor;
  const [title, setTitle] = useState(schedule?.title ?? "");
  const [amount, setAmount] = useState(schedule ? formatMoney(schedule.amountCents).replace(/[$,]/g, "") : "");
  const [firstDate, setFirstDate] = useState(schedule?.firstDate ?? today);
  const [cadence, setCadence] = useState<FinanceCadence>(schedule?.cadence ?? (kind === "income" ? "biweekly" : "monthly"));
  const [accountId, setAccountId] = useState(schedule?.accountId ?? ledger.accounts[0]?.id ?? "");
  const categories = ledger.categories.filter((category) => category.kind === kind);
  const suggested = kind === "income" ? "paycheck" : "other-expense";
  const [categoryId, setCategoryId] = useState(schedule?.categoryId
    ?? categories.find((item) => item.id === suggested)?.id ?? categories[0]?.id ?? "");
  const [reminder, setReminder] = useState(schedule?.reminderDays == null ? "" : String(schedule.reminderDays));
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [enabling, setEnabling] = useState(false);

  async function submit(item: FinanceSchedule) {
    setError("");
    try {
      await onSave(item);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t save this schedule.");
    }
  }

  async function save() {
    const date = firstDate.trim();
    const amountCents = parseCents(amount);
    if (!title.trim()) return setError("Enter a name for this schedule.");
    if (amountCents === null) return setError("Enter a positive USD amount with up to two decimal places.");
    if (!isDateKey(date)) return setError("Enter a valid first date in YYYY-MM-DD format.");
    if (!accountId || !categoryId) return setError("Choose an account and category.");
    await submit({
      id: schedule?.id ?? uid("schedule"), title: title.trim(), amountCents, kind,
      firstDate: date, cadence, accountId, categoryId, paused: schedule?.paused ?? false,
      reminderDays: reminder === "" ? null : Number(reminder),
    });
  }

  async function enable() {
    setEnabling(true);
    try {
      if (await enableDeviceReminders()) {
        await syncFinanceReminderSnapshot(snapshot);
        setHint("Phone notifications are enabled.");
      } else {
        setHint("Allow notifications in your device settings to receive phone reminders.");
      }
    } catch {
      setHint("Phone reminders couldn’t be enabled. Try again.");
    } finally {
      setEnabling(false);
    }
  }

  return (
    <FormModal open title="Finance" heading={schedule ? "Edit schedule" : kind === "income" ? "Add income source" : "Add bill"} onClose={onClose}>
      <Text style={fieldStyles.label}>Schedule name</Text>
      <TextInput accessibilityLabel="Schedule name" value={title} onChangeText={setTitle} maxLength={120}
        placeholder={kind === "income" ? "e.g. Paycheck" : "e.g. Internet bill"}
        placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
      <Text style={fieldStyles.label}>Expected amount (USD)</Text>
      <TextInput accessibilityLabel="Expected amount (USD)" value={amount} onChangeText={setAmount} maxLength={17}
        inputMode="decimal" placeholder="0.00" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
      <Text style={fieldStyles.label}>First scheduled date</Text>
      <TextInput accessibilityLabel="First scheduled date" value={firstDate} onChangeText={setFirstDate} maxLength={10}
        placeholder="YYYY-MM-DD" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
      <Text style={fieldStyles.label}>Repeat</Text>
      <FilterChoices label="Schedule frequency" choices={financeCadences} value={cadence} onChange={setCadence} />
      <Text style={fieldStyles.label}>Account</Text>
      <FilterChoices label="Schedule account" choices={ledger.accounts.map((item) => ({ value: item.id, title: item.name }))}
        value={accountId} onChange={setAccountId} />
      <Text style={fieldStyles.label}>Category</Text>
      <FilterChoices label="Schedule category" choices={categories.map((item) => ({ value: item.id, title: item.name }))}
        value={categoryId} onChange={setCategoryId} />
      <Text style={fieldStyles.label}>Reminder at 9:00 AM</Text>
      <FilterChoices label="Finance reminder" choices={reminderChoices} value={reminder} onChange={setReminder} />
      {reminder ? <Text style={fieldStyles.hint}>
        {supportsDeviceReminders ? "Notifications use a generic Finance message." : "Reminders appear while Finance is open in this browser."}
      </Text> : null}
      {reminder && supportsDeviceReminders ? (
        <Pressable accessibilityRole="button" disabled={enabling} onPress={enable} style={styles.action}>
          <Text style={styles.link}>Enable phone notifications</Text>
        </Pressable>
      ) : null}
      {hint ? <Text accessibilityLiveRegion="polite" style={fieldStyles.hint}>{hint}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
      <SheetActions confirmLabel="Save schedule" onCancel={onClose} onConfirm={save} />
      {schedule ? (
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => submit({ ...schedule, paused: !schedule.paused })}>
          <Text style={styles.link}>{schedule.paused ? "Resume schedule" : "Pause schedule"}</Text>
        </Pressable>
      ) : null}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  action: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: 8 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
