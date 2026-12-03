import { useState } from "react";
import { Bell } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import ReviewAnalytics from "@/components/ReviewAnalytics";
import ReviewRecommendations from "@/components/ReviewRecommendations";
import ReviewReminderSettings from "@/components/ReviewReminderSettings";
import { ReviewPeriod, SavedReviews } from "@/components/ReviewRecaps";
import { colors, fonts } from "@/constants/theme";

const recapViews = [
  { value: "daily", title: "Daily" },
  { value: "weekly", title: "Weekly" },
  { value: "history", title: "History" },
] as const;

const insightViews = [
  { value: "analytics", title: "Analytics" },
  { value: "recommendations", title: "Recommendations" },
] as const;

type ReviewView = (typeof recapViews | typeof insightViews)[number]["value"];

export default function ReviewScreen() {
  const [view, setView] = useState<ReviewView>("weekly");
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);

  function selectView(next: ReviewView) {
    setView(next);
    setSavedKey(null);
  }

  return (
    <CommandPage key={savedKey ?? view} title="Review">
      <View accessibilityLabel="Review periods and history" style={styles.recapSwitch}>
        {recapViews.map(({ value, title }) => (
          <Pressable key={value} accessibilityRole="button" aria-selected={view === value}
            onPress={() => selectView(value)}
            style={({ pressed }) => [styles.recapButton, view === value && styles.selected, pressed && styles.pressed]}>
            <Text style={[styles.recapLabel, view === value && styles.selectedLabel]}>{title}</Text>
          </Pressable>
        ))}
      </View>
      <View accessibilityLabel="Review tools" style={styles.tools}>
        {insightViews.map(({ value, title }) => (
          <Pressable key={value} accessibilityRole="button" aria-selected={view === value}
            onPress={() => selectView(value)}
            style={({ pressed }) => [styles.toolButton, view === value && styles.selected, pressed && styles.pressed]}>
            <Text style={[styles.toolLabel, view === value && styles.selectedLabel]}>{title}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" accessibilityLabel="Review reminders" onPress={() => setRemindersOpen(true)}
          style={({ pressed }) => [styles.toolButton, pressed && styles.pressed]}>
          <Bell size={16} color={colors.primary} />
          <Text style={styles.toolLabel}>Reminders</Text>
        </Pressable>
      </View>
      {view === "analytics" ? <ReviewAnalytics /> : null}
      {view === "recommendations" ? <ReviewRecommendations /> : null}
      {view === "history" ? <SavedReviews selectedKey={savedKey} onSelect={setSavedKey} /> : null}
      {view === "daily" || view === "weekly" ? (
        <ReviewPeriod key={view} kind={view} onViewSaved={(key) => { setSavedKey(key); setView("history"); }} />
      ) : null}
      {remindersOpen ? <ReviewReminderSettings onClose={() => setRemindersOpen(false)} /> : null}
    </CommandPage>
  );
}

const styles = StyleSheet.create({
  recapSwitch: { marginTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 4, padding: 4, borderRadius: 24, backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.border },
  recapButton: { flexGrow: 1, flexBasis: 62, minHeight: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 8, borderRadius: 20 },
  recapLabel: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 15, textAlign: "center" },
  selected: { backgroundColor: colors.secondary },
  selectedLabel: { color: colors.foreground, fontFamily: fonts.semibold },
  pressed: { opacity: 0.76 },
  tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 8 },
  toolButton: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 5, paddingHorizontal: 7, borderRadius: 22 },
  toolLabel: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 13 },
});
