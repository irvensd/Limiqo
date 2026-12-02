import { useCallback, useMemo } from "react";
import { nextReviewNotices } from "@/lib/review-reminders";
import { taskReminders } from "@/lib/task-automation";
import { useStore } from "@/lib/store";
import { useReminderNotices } from "@/lib/use-reminder-notices";

export default function ReminderSync() {
  const { state } = useStore();
  const reminders = useMemo(() => taskReminders(state.tasks), [state.tasks]);
  const recurring = useCallback((after: number) => nextReviewNotices(state.reviewReminders, after), [state.reviewReminders]);
  useReminderNotices(reminders, recurring);
  return null;
}
