import { useEffect } from "react";
import type { TaskReminder } from "./task-automation";
import { useUI } from "./ui";

export function useReminderNotices(reminders: TaskReminder[]) {
  const { say } = useUI();
  useEffect(() => {
    let cursor = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const now = Date.now();
      const due = reminders.filter((item) => item.at > cursor && item.at <= now);
      if (due.length) say(due.map((item) => item.label + " · " + item.title).join("\n"));
      cursor = now;
      const next = reminders.find((item) => item.at > now);
      if (next) timer = setTimeout(tick, Math.min(next.at - now, 2147483647));
    }
    tick();
    return () => clearTimeout(timer);
  }, [reminders, say]);
}
