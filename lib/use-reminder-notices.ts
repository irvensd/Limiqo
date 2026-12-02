import { useEffect } from "react";
import type { TaskReminder } from "./task-automation";
import { useUI } from "./ui";

export function useReminderNotices(reminders: TaskReminder[], recurring?: (after: number) => TaskReminder[]) {
  const { say } = useUI();
  useEffect(() => {
    let cursor = Date.now();
    let timer: ReturnType<typeof setTimeout>;

    function tick() {
      const now = Date.now();
      const due = [...reminders, ...(recurring?.(cursor) ?? [])]
        .filter((item) => item.at > cursor && item.at <= now)
        .sort((a, b) => a.at - b.at);
      if (due.length) say(due.map((item) => item.label + " · " + item.title).join("\n"));
      cursor = now;
      const next = reminders.find((item) => item.at > now)?.at ?? Infinity;
      const nextRecurring = Math.min(...(recurring?.(now) ?? []).map(({ at }) => at));
      const nextAt = Math.min(next, nextRecurring);
      if (Number.isFinite(nextAt)) timer = setTimeout(tick, Math.min(nextAt - now, 2147483647));
    }

    tick();
    return () => clearTimeout(timer);
  }, [reminders, recurring, say]);
}
