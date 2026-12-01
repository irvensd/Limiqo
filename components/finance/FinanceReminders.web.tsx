import { useMemo } from "react";
import { financeReminders } from "@/lib/finance/schedules";
import type { FinanceSnapshot } from "@/lib/finance/vault";
import { useReminderNotices } from "@/lib/use-reminder-notices";

export default function FinanceReminders({ snapshot }: { snapshot: FinanceSnapshot }) {
  const reminders = useMemo(() => financeReminders(snapshot.ledger, new Date()).map((item) => ({
    ...item, label: "Finance reminder", title: "Review what’s due.",
  })), [snapshot.ledger]);
  useReminderNotices(reminders);
  return null;
}
