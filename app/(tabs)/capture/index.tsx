import { Link, useLocalSearchParams } from "expo-router";
import { ArrowUpRight, Lightbulb } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import QuickCaptureForm from "@/components/QuickCaptureForm";
import { colors, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";

export default function CaptureScreen() {
  const { area } = useLocalSearchParams<{ area?: string }>();
  const { state } = useStore();
  const ideaCount = state.ideas.filter((idea) => idea.status !== "archived").length;

  return (
    <CommandPage title="Capture" subtitle="Add a task or save an idea before it slips away.">
      <View style={styles.card}>
        <QuickCaptureForm key={area ?? ""} defaultArea={area} showAreas />
      </View>
      <Link href="/(tabs)/capture/ideas" asChild>
        <Pressable style={styles.shelf}>
          <Lightbulb size={22} color={colors.primary} />
          <View style={styles.shelfText}>
            <Text style={styles.heading}>Idea Quarantine</Text>
            <Text style={styles.detail}>{ideaCount === 1 ? "1 idea on the shelf" : `${ideaCount} ideas on the shelf`}</Text>
          </View>
          <ArrowUpRight size={18} color={colors.mutedForeground} />
        </Pressable>
      </Link>
    </CommandPage>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.card,
  },
  shelf: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    marginTop: 16,
    minHeight: 60,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
  },
  shelfText: { flex: 1, gap: 4 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13 },
});
