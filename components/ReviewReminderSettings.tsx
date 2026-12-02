import { useState } from "react";
import { StyleSheet, Switch, Text, TextInput, View } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors } from "@/constants/theme";
import { enableDeviceReminders, supportsDeviceReminders, syncReviewDeviceReminders } from "@/lib/device-reminders";
import { parseScheduleTime } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const weekdays = [
  { value: "2", title: "Monday" }, { value: "3", title: "Tuesday" }, { value: "4", title: "Wednesday" },
  { value: "5", title: "Thursday" }, { value: "6", title: "Friday" }, { value: "7", title: "Saturday" },
  { value: "1", title: "Sunday" },
];

export default function ReviewReminderSettings({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { say } = useUI();
  const current = state.reviewReminders;
  const [daily, setDaily] = useState(current.daily);
  const [weekly, setWeekly] = useState(current.weekly);
  const [message, setMessage] = useState("");

  async function save() {
    const dailyTime = parseScheduleTime(daily.time);
    const weeklyTime = parseScheduleTime(weekly.time);
    if ((daily.enabled && !dailyTime) || (weekly.enabled && !weeklyTime)) {
      setMessage("Enter a valid time for each enabled reminder, such as 8:00 PM or 20:00.");
      return;
    }
    const settings = {
      daily: { ...daily, time: dailyTime ?? current.daily.time },
      weekly: { ...weekly, time: weeklyTime ?? current.weekly.time },
    };
    if (!await dispatch({ type: "set-review-reminders", settings })) return;

    if (supportsDeviceReminders) {
      try {
        const granted = !(daily.enabled || weekly.enabled) || await enableDeviceReminders();
        await syncReviewDeviceReminders(settings);
        if (!granted) {
          setMessage("Settings saved. Allow Limiqo notifications in your phone settings to receive the prompts.");
          return;
        }
      } catch {
        setMessage("Settings saved. Phone reminders couldn’t sync. Try saving again.");
        return;
      }
    }
    say("Review reminder settings saved.");
    onClose();
  }

  return (
    <FormModal open title="Review" heading="Review reminders" onClose={onClose}>
      <Text style={fieldStyles.hint}>{supportsDeviceReminders
        ? "Prompts follow your phone’s local time."
        : "Prompts appear while Limiqo is open in this browser."}</Text>
      <View style={styles.section}>
        <View style={styles.toggle}>
          <SectionLabel>Daily review</SectionLabel>
          <Switch accessibilityLabel="Daily review reminder" value={daily.enabled}
            onValueChange={(enabled) => { setDaily({ ...daily, enabled }); setMessage(""); }} />
        </View>
        {daily.enabled ? (
          <ReminderTimeField label="Daily reminder time" time={daily.time} onChange={(time) => {
            setDaily({ ...daily, time }); setMessage("");
          }} />
        ) : null}
      </View>
      <View style={styles.section}>
        <View style={styles.toggle}>
          <SectionLabel>Weekly review</SectionLabel>
          <Switch accessibilityLabel="Weekly review reminder" value={weekly.enabled}
            onValueChange={(enabled) => { setWeekly({ ...weekly, enabled }); setMessage(""); }} />
        </View>
        {weekly.enabled ? (
          <>
            <Text style={fieldStyles.label}>Day of week</Text>
            <FilterChoices label="Weekly reminder day" choices={weekdays} value={String(weekly.weekday)}
              onChange={(day) => setWeekly({ ...weekly, weekday: Number(day) })} />
            <ReminderTimeField label="Weekly reminder time" time={weekly.time} onChange={(time) => {
              setWeekly({ ...weekly, time }); setMessage("");
            }} />
          </>
        ) : null}
      </View>
      {message ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{message}</Text> : null}
      <SheetActions confirmLabel="Save reminders" onCancel={onClose} onConfirm={save} />
    </FormModal>
  );
}

function ReminderTimeField({ label, time, onChange }: { label: string; time: string; onChange: (time: string) => void }) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} value={time}
        onChangeText={onChange} placeholder="e.g. 8:00 PM" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 16 },
  toggle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
});
