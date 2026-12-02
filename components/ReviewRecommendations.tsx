import { useMemo, useState } from "react";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { localDateKey } from "@/lib/helpers";
import { buildReviewRecommendations } from "@/lib/review-recommendations";
import { useStore } from "@/lib/store";

export default function ReviewRecommendations() {
  const { state, now } = useStore();
  const recommendations = useMemo(() => buildReviewRecommendations(state, now), [state, now]);
  const [editing, setEditing] = useState<{ kind: "schedule" | "edit"; task: Task } | null>(null);
  const today = localDateKey(now);

  return (
    <View style={styles.list}>
      {!recommendations.length ? <Text style={styles.reason}>No recommendations right now. Check back after more planner activity.</Text> : null}
      {recommendations.map(({ id, title, reason, suggestion, action }) => (
        <View key={id} style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.reason}>{reason}</Text>
          <Text style={styles.suggestion}>{suggestion}</Text>
          <View style={styles.action}>
            {action.kind === "goals" ? (
              <Link href={{ pathname: "/(tabs)/plan/goals", params: { area: action.area } }} asChild>
                <Pressable style={styles.link} accessibilityLabel={"Open Goals for " + title}>
                  <Text style={styles.linkText}>Open Goals</Text>
                </Pressable>
              </Link>
            ) : (
              <ActionChip label={action.kind === "schedule" ? "Set a new time" : "Edit task"}
                accessibilityLabel={(action.kind === "schedule" ? "Set a new time for " : "Edit task ") + title}
                onPress={() => setEditing(action)} />
            )}
          </View>
        </View>
      ))}
      {editing?.kind === "edit" ? <QuickCaptureSheet task={editing.task} onClose={() => setEditing(null)} /> : null}
      {editing?.kind === "schedule" ? (
        <ScheduleTaskSheet day={today} earliestDefaultDay={today} available={[]} task={editing.task} heading="Set a new time"
          onClose={() => setEditing(null)} onSave={() => setEditing(null)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 16, gap: 12 },
  card: { padding: 14, gap: 8, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  reason: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  suggestion: { color: colors.foreground, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  action: { alignSelf: "flex-start" },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
