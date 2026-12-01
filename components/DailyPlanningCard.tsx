import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FormModal from "@/components/FormModal";
import { fieldStyles, SheetActions } from "@/components/fields";
import { SectionLabel } from "@/components/Type";
import { colors, fonts } from "@/constants/theme";
import type { buildDailyPlan } from "@/lib/daily-planning";
import { useStore } from "@/lib/store";

export default function DailyPlanningCard({ plan }: { plan: ReturnType<typeof buildDailyPlan> }) {
  const { dispatch } = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  async function save() {
    if (draft === null) return;
    const value = draft.trim();
    const minutes = value === "" ? null : Number(value);
    if (minutes !== null && (!/^\d+$/.test(value) || minutes > 1440)) {
      setInvalid(true);
      return;
    }
    if (await dispatch({ type: "set-daily-capacity", minutes })) setDraft(null);
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <SectionLabel>Time available today</SectionLabel>
        <ActionChip label={plan.capacity === null ? "Set time" : "Edit time"} onPress={() => {
          setDraft(plan.capacity === null ? "" : String(plan.capacity));
          setInvalid(false);
        }} />
      </View>
      {plan.remaining === null ? null : (
        <>
          <Text style={styles.amount}>{plan.remaining} min left of {plan.capacity} min</Text>
          <Text style={styles.detail}>{plan.scheduled} min scheduled · {plan.priorities} min for other task work</Text>
          {plan.capacity !== null && plan.scheduled + plan.priorities > plan.capacity ? <Text style={styles.detail}>
            {plan.scheduled + plan.priorities - plan.capacity} min over your available time.
          </Text> : null}
          {plan.unknownCommitments > 0 ? <Text style={styles.detail}>
            {plan.unknownCommitments} {plan.unknownCommitments === 1 ? "commitment needs" : "commitments need"} a time estimate.
          </Text> : null}
          {plan.unestimated > 0 ? <Text style={styles.detail}>Add estimates to include more tasks in time-fit suggestions.</Text> : null}
        </>
      )}
      {draft !== null ? (
        <FormModal open title="Today" heading="Available time" onClose={() => setDraft(null)}>
          <Text style={fieldStyles.label}>Minutes you can spend on tasks today</Text>
          <TextInput accessibilityLabel="Available minutes" value={draft} onChangeText={(value) => {
            setDraft(value);
            setInvalid(false);
          }} placeholder="e.g. 120" placeholderTextColor={colors.mutedForeground}
            inputMode="numeric" style={fieldStyles.input} />
          {invalid ? <Text accessibilityRole="alert" style={fieldStyles.hint}>Enter 0 to 1440 whole minutes.</Text> : null}
          <Text style={fieldStyles.hint}>Include time for tasks already on your calendar. Clear the field to remove today’s time limit.</Text>
          <SheetActions confirmLabel="Save time" onCancel={() => setDraft(null)} onConfirm={save} />
        </FormModal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 24, padding: 14, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  amount: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 18 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
});
