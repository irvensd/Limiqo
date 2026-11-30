import { useState } from "react";
import { Link } from "expo-router";
import { Check } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ConfirmSheet from "@/components/ConfirmSheet";
import ProgressBar from "@/components/ProgressBar";
import { SectionLabel } from "@/components/Type";
import { colors, fonts } from "@/constants/theme";
import { daysRemaining, formatShortDate, startOfLocalDay } from "@/lib/helpers";
import { useStore } from "@/lib/store";

const checks = [
  { key: "clearedInbox", label: "Cleared the idea inbox" },
  { key: "choseTomorrow", label: "Chose a first step for tomorrow" },
  { key: "archivedOne", label: "Archived something I no longer need" },
] as const;

export default function WeeklyReview() {
  const { state, dispatch, now } = useStore();
  const [resetOpen, setResetOpen] = useState(false);
  const start = startOfLocalDay(now);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const completed = state.tasks.filter((task) => {
    if (!task.done || !task.completedAt) return false;
    const date = new Date(task.completedAt);
    return date >= start && date < end;
  }).length;
  const activeProjects = state.projects.filter((project) => project.status === "active").length;
  const readyIdeas = state.ideas.filter((idea) =>
    idea.status !== "archived" && daysRemaining(idea.capturedAt, state.user.quarantineDays, now) <= 0,
  ).length;
  const checked = checks.filter(({ key }) => state.review[key]).length;
  const stats = [
    { label: "Steps completed", value: completed },
    { label: "Active projects", value: activeProjects },
    { label: "Ideas ready", value: readyIdeas },
  ];

  return (
    <View style={styles.review}>
      <SectionLabel>{`Week of ${formatShortDate(start.toISOString())}`}</SectionLabel>
      <View style={styles.cards}>
        {stats.map(({ label, value }) => (
          <View key={label} style={styles.card}>
            <Text style={styles.number}>{value}</Text>
            <Text style={styles.detail}>{label}</Text>
          </View>
        ))}
      </View>
      {readyIdeas > 0 ? <Link href="/(tabs)/capture/ideas" style={styles.link}>Review ideas</Link> : null}
      <View style={styles.checklist}>
        <View style={styles.checkHead}>
          <SectionLabel>Weekly check-in</SectionLabel>
          <Text style={styles.detail}>{checked} of {checks.length} complete</Text>
        </View>
        <ProgressBar value={checked / checks.length * 100} />
        {checks.map(({ key, label }) => (
          <Pressable
            key={key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: state.review[key] }}
            aria-checked={state.review[key]}
            accessibilityLabel={label}
            onPress={() => dispatch({ type: "set-review", key })}
            style={styles.row}
          >
            <View style={[styles.check, state.review[key] && styles.checked]}>
              {state.review[key] ? <Check size={15} weight="bold" color={colors.primaryForeground} /> : null}
            </View>
            <Text style={styles.rowText}>{label}</Text>
          </Pressable>
        ))}
        {checked > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setResetOpen(true)} style={styles.reset}>
            <Text style={styles.link}>Reset checklist</Text>
          </Pressable>
        ) : null}
      </View>
      <ConfirmSheet
        open={resetOpen}
        kicker="Review"
        heading="Reset the weekly checklist?"
        body="Clear the checks so you can start a new check-in."
        confirmLabel="Reset checklist"
        onClose={() => setResetOpen(false)}
        onConfirm={async () => {
          if (await dispatch({ type: "reset-review" })) setResetOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  review: { marginTop: 24, gap: 14 },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { flex: 1, minWidth: 84, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 14, padding: 12, gap: 6 },
  number: { color: colors.primary, fontSize: 27, fontFamily: fonts.semibold },
  detail: { color: colors.mutedForeground, fontSize: 13, lineHeight: 18, fontFamily: fonts.regular },
  checklist: { marginTop: 14, gap: 8 },
  checkHead: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 52, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: colors.mutedForeground, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  rowText: { color: colors.foreground, fontSize: 15, flex: 1, fontFamily: fonts.medium },
  reset: { alignSelf: "flex-start", justifyContent: "center", minHeight: 44 },
  link: { color: colors.primary, fontSize: 13, fontFamily: fonts.medium },
});
