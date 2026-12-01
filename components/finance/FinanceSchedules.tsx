import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import PrimaryButton from "@/components/PrimaryButton";
import { SectionLabel } from "@/components/Type";
import type { FinanceScheduleEditor } from "@/components/finance/FinanceScheduleSheet";
import { colors, fonts } from "@/constants/theme";
import { formatMoney, type FinanceLedger, type FinanceSchedule, type Transaction, type TransactionKind } from "@/lib/finance/ledger";
import { financeCadences, nextPayment, recordedPayments } from "@/lib/finance/schedules";
import { formatCalendarDay } from "@/lib/schedule";

const groups = [{ kind: "income", title: "Paydays", add: "Add income source" }, { kind: "expense", title: "Bills", add: "Add bill" }] as const;
const dateLabel = (date: string) => formatCalendarDay(date, { month: "short", day: "numeric", year: "numeric" });

export default function FinanceSchedules({ ledger, today, onEdit, onRecord, onOpenTransaction }: {
  ledger: FinanceLedger;
  today: string;
  onEdit: (editor: FinanceScheduleEditor) => void;
  onRecord: (schedule: FinanceSchedule, dueDate: string) => Promise<void>;
  onOpenTransaction: (transaction: Transaction) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [error, setError] = useState("");
  const paid = recordedPayments(ledger);
  const scheduled = ledger.schedules.map((schedule) => ({ schedule, due: nextPayment(schedule, paid.get(schedule.id)) }))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.schedule.title.localeCompare(b.schedule.title));
  const history = ledger.transactions.filter((item) => item.occurrence).sort((a, b) => b.date.localeCompare(a.date));

  async function record(schedule: FinanceSchedule, due: string) {
    setError("");
    try {
      await onRecord(schedule, due);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Finance couldn’t record this payment.");
    }
  }

  function dueLabel(due: string | null, kind: TransactionKind) {
    if (!due) return "Paused";
    if (due < today) return (kind === "income" ? "Expected " : "Overdue since ") + dateLabel(due);
    if (due === today) return kind === "income" ? "Expected today" : "Due today";
    return (kind === "income" ? "Next payday · " : "Due · ") + dateLabel(due);
  }

  return (
    <>
      {groups.map(({ kind, title, add }) => {
        const items = scheduled.filter((item) => item.schedule.kind === kind);
        return (
          <View key={kind} style={styles.group}>
            <View style={styles.header}>
              <SectionLabel>{title}</SectionLabel>
              <PrimaryButton label={add} onPress={() => onEdit({ kind })} />
            </View>
            {items.length === 0 ? <Text style={styles.detail}>{kind === "income" ? "No income schedules yet." : "No bills scheduled yet."}</Text> : null}
            {items.map(({ schedule, due }) => (
              <View key={schedule.id} style={styles.card}>
                <View style={styles.header}>
                  <Pressable accessibilityRole="button" accessibilityLabel={"Edit schedule " + schedule.title} style={styles.name}
                    onPress={() => onEdit({ kind, schedule })}>
                    <Text style={styles.title}>{schedule.title}</Text>
                    <Text style={styles.detail}>{dueLabel(due, kind)} · {financeCadences.find((item) => item.value === schedule.cadence)?.title}</Text>
                  </Pressable>
                  <Text style={styles.title}>{formatMoney(schedule.amountCents)}</Text>
                </View>
                {due ? <ActionChip label={kind === "income" ? "Record paycheck" : "Mark paid"}
                  accessibilityLabel={(kind === "income" ? "Record paycheck" : "Mark paid") + " · " + schedule.title}
                  tone="primary" onPress={() => { void record(schedule, due); }} /> : null}
              </View>
            ))}
          </View>
        );
      })}
      {error ? <Text accessibilityRole="alert" style={styles.detail}>{error}</Text> : null}
      {history.length ? (
        <View style={styles.group}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: historyOpen }} style={styles.history}
            onPress={() => setHistoryOpen(!historyOpen)}>
            <Text style={styles.link}>Recorded payments ({history.length})</Text>
          </Pressable>
          {historyOpen && history.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={"Edit recorded " + item.title}
              style={styles.card} onPress={() => onOpenTransaction(item)}>
              <View style={styles.header}>
                <View style={styles.name}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.detail}>{item.kind === "income" ? "Received" : "Paid"} · {dateLabel(item.date)}</Text>
                </View>
                <Text style={styles.title}>{formatMoney(item.amountCents)}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: 24, gap: 8 },
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { flex: 1, minHeight: 44, justifyContent: "center", gap: 3 },
  card: { padding: 12, gap: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  title: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 15 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  history: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 14 },
});
