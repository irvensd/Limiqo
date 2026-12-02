import { useState } from "react";
import { StyleSheet, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import ReviewAnalytics from "@/components/ReviewAnalytics";
import ReviewRecommendations from "@/components/ReviewRecommendations";
import ReviewReminderSettings from "@/components/ReviewReminderSettings";
import { ReviewPeriod, SavedReviews } from "@/components/ReviewRecaps";

const views = [
  { value: "daily", title: "Daily" },
  { value: "weekly", title: "Weekly" },
  { value: "history", title: "History" },
  { value: "analytics", title: "Analytics" },
  { value: "recommendations", title: "Recommendations" },
] as const;

export default function ReviewScreen() {
  const [view, setView] = useState<(typeof views)[number]["value"]>("weekly");
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);

  return (
    <CommandPage key={savedKey ?? view} title="Review" subtitle="See what you finished and choose what to carry forward.">
      <View style={styles.filters}>
        <FilterChoices label="Review sections" choices={views} value={view} onChange={(next) => {
          setView(next);
          setSavedKey(null);
        }} />
        <View style={styles.reminderAction}>
          <ActionChip label="Review reminders" onPress={() => setRemindersOpen(true)} />
        </View>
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
  filters: { marginTop: 16, gap: 8 },
  reminderAction: { alignSelf: "flex-start" },
});
