import { useEffect } from "react";
import { syncFinanceReminderSnapshot } from "@/lib/finance/notifications";
import type { FinanceSnapshot } from "@/lib/finance/vault";
import { useUI } from "@/lib/ui";

export default function FinanceReminders({ snapshot }: { snapshot: FinanceSnapshot }) {
  const { say } = useUI();
  useEffect(() => {
    void syncFinanceReminderSnapshot(snapshot).catch(() => {
      say("Finance is saved. Reminder sync will retry when Limiqo reopens.");
    });
  }, [snapshot, say]);
  return null;
}
