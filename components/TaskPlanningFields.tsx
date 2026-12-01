import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import { fieldStyles } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import type { TaskPlanning } from "@/lib/data";
import { enableDeviceReminders, supportsDeviceReminders, syncDeviceReminders } from "@/lib/device-reminders";
import { useStore } from "@/lib/store";

const repeats = [
  { value: "", title: "Never" }, { value: "daily", title: "Daily" },
  { value: "weekly", title: "Weekly" }, { value: "monthly", title: "Monthly" },
] as const;
const reminders = [
  { value: "", title: "Off" }, { value: "0", title: "At time" }, { value: "10", title: "10 min before" },
  { value: "60", title: "1 hour before" }, { value: "1440", title: "1 day before" },
];

export default function TaskPlanningFields({ planning, onChange, hasSchedule, hasDeadline, initiallyOpen = false }: {
  planning: TaskPlanning;
  onChange: (value: TaskPlanning) => void;
  hasSchedule: boolean;
  hasDeadline: boolean;
  initiallyOpen?: boolean;
}) {
  const { state } = useStore();
  const [open, setOpen] = useState(initiallyOpen);
  const [enabling, setEnabling] = useState(false);
  const [message, setMessage] = useState("");
  if (!hasSchedule && !hasDeadline) return null;

  async function enable() {
    setEnabling(true);
    try {
      if (await enableDeviceReminders()) {
        await syncDeviceReminders(state.tasks);
        setMessage("Phone notifications are enabled.");
      } else {
        setMessage("Allow notifications in your device settings to receive phone reminders.");
      }
    } catch {
      setMessage("Phone reminders couldn’t be enabled. Try again.");
    } finally {
      setEnabling(false);
    }
  }

  function reminderField(key: "scheduleReminder" | "deadlineReminder", label: string) {
    const value = planning[key];
    return (
      <View>
        <Text style={fieldStyles.label}>{label}</Text>
        <FilterChoices label={label} choices={reminders} value={value === null ? "" : String(value)}
          onChange={(next) => onChange({ ...planning, [key]: next === "" ? null : Number(next) })} />
      </View>
    );
  }

  const hasReminder = (hasSchedule && planning.scheduleReminder !== null) || (hasDeadline && planning.deadlineReminder !== null);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.action}>
        <Text style={styles.link}>Repeat and reminders</Text>
      </Pressable>
      {open ? (
        <>
          <Text style={fieldStyles.label}>Repeat</Text>
          <FilterChoices label="Repeat" choices={repeats} value={planning.repeat ?? ""}
            onChange={(next) => onChange({ ...planning, repeat: next || null })} />
          {planning.repeat ? <Text style={fieldStyles.hint}>Completing this task creates its next occurrence.</Text> : null}
          {hasSchedule ? reminderField("scheduleReminder", "Scheduled task reminder") : null}
          {hasDeadline ? reminderField("deadlineReminder", "Deadline reminder · 9:00 AM on the due date") : null}
          {hasReminder && supportsDeviceReminders ? (
            <Pressable accessibilityRole="button" disabled={enabling} onPress={enable} style={styles.action}>
              <Text style={styles.link}>Enable phone notifications</Text>
            </Pressable>
          ) : null}
          {message ? <Text accessibilityLiveRegion="polite" style={fieldStyles.hint}>{message}</Text> : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  action: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: 6 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
