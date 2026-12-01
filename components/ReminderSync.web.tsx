import { useMemo } from "react";
import { taskReminders } from "@/lib/task-automation";
import { useStore } from "@/lib/store";
import { useReminderNotices } from "@/lib/use-reminder-notices";

export default function ReminderSync() {
  const { state } = useStore();
  const reminders = useMemo(() => taskReminders(state.tasks), [state.tasks]);
  useReminderNotices(reminders);
  return null;
}
