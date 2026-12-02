import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import FilterChoices from "@/components/FilterChoices";
import { fieldStyles } from "@/components/fields";
import { colors } from "@/constants/theme";
import type { TaskTiming } from "@/lib/data";
import { localDateKey } from "@/lib/helpers";
import { useStore } from "@/lib/store";
import { isDateKey, isEstimateMinutes } from "@/lib/task-timing";

const estimates = [15, 30, 60].map((minutes) => ({ value: String(minutes), title: `${minutes} min` }));

function timingDraft(timing?: Partial<TaskTiming>) {
  return {
    dueDate: timing?.dueDate ?? "",
    estimate: timing?.estimateMinutes == null ? "" : String(timing.estimateMinutes),
  };
}

export function useTaskTiming(timing?: Partial<TaskTiming>) {
  const [draft, setDraft] = useState(() => timingDraft(timing));
  const [submitted, setSubmitted] = useState(false);
  const dueDate = draft.dueDate.trim() || null;
  const estimate = draft.estimate.trim();
  const estimateMinutes = estimate ? Number(estimate) : null;
  const invalidDate = dueDate !== null && !isDateKey(dueDate);
  const invalidEstimate = estimateMinutes !== null && (!/^\d+$/.test(estimate) || !isEstimateMinutes(estimateMinutes));

  function read(): TaskTiming | null {
    setSubmitted(true);
    return invalidDate || invalidEstimate ? null : { dueDate, estimateMinutes };
  }

  function reset() {
    setSubmitted(false);
    setDraft(timingDraft());
  }

  return {
    fields: { draft, setDraft, dateError: submitted && invalidDate, estimateError: submitted && invalidEstimate },
    read,
    reset,
  };
}

export default function TaskTimingFields({ draft, setDraft, dateError, estimateError, dateLabel = "Due date" }:
  ReturnType<typeof useTaskTiming>["fields"] & { dateLabel?: string }) {
  const { now } = useStore();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);

  function setDate(value: string) {
    setDraft((current) => ({ ...current, dueDate: value }));
  }

  function setEstimate(value: string) {
    setDraft((current) => ({ ...current, estimate: value }));
  }

  return (
    <View style={styles.fields}>
      <Text style={fieldStyles.label}>{dateLabel}</Text>
      <TextInput
        accessibilityLabel={dateLabel}
        value={draft.dueDate}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.mutedForeground}
        autoCapitalize="none"
        autoCorrect={false}
        style={fieldStyles.input}
      />
      {dateError ? <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a valid date in YYYY-MM-DD format.</Text> : null}
      <View style={styles.shortcuts}>
        <FilterChoices label={dateLabel + " shortcuts"} value={draft.dueDate} onChange={setDate} choices={[
          { value: localDateKey(now), title: "Today" },
          { value: localDateKey(tomorrow), title: "Tomorrow" },
          { value: "", title: "No date" },
        ]} />
      </View>
      <Text style={fieldStyles.label}>Time estimate (minutes)</Text>
      <TextInput
        accessibilityLabel="Time estimate (minutes)"
        value={draft.estimate}
        onChangeText={setEstimate}
        placeholder="e.g. 30"
        placeholderTextColor={colors.mutedForeground}
        inputMode="numeric"
        style={fieldStyles.input}
      />
      {estimateError ? <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter a positive whole number of minutes.</Text> : null}
      <View style={styles.shortcuts}>
        <FilterChoices label="Time estimate shortcuts" value={draft.estimate} onChange={setEstimate} choices={estimates} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { paddingBottom: 4 },
  shortcuts: { marginTop: 8 },
});
