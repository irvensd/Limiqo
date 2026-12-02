import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { syncDeviceReminders } from "@/lib/device-reminders";
import { refreshFinanceReminders } from "@/lib/finance/notifications";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

export default function ReminderSync() {
  const { state } = useStore();
  const { say } = useUI();
  const reported = useRef(false);

  useEffect(() => {
    function refresh() {
      void refreshFinanceReminders().catch(() => {
        // Finance stays encrypted until the device key can be opened.
      });
    }
    refresh();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") refresh();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    function sync() {
      void syncDeviceReminders(state.tasks, state.reviewReminders).then(() => {
        reported.current = false;
      }).catch(() => {
        if (reported.current) return;
        reported.current = true;
        say("Phone reminders couldn’t sync. Reopen Limiqo to try again.");
      });
    }
    sync();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") sync();
    });
    return () => subscription.remove();
  }, [state.tasks, state.reviewReminders, say]);
  return null;
}
