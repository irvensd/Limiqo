import { Link, useLocalSearchParams } from "expo-router";
import { CaretRight, Lightbulb } from "phosphor-react-native";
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
    <CommandPage title="Capture" keyboardDismissMode="on-drag">
      <View style={styles.capture}>
        <QuickCaptureForm key={area ?? ""} defaultArea={area} />
      </View>
      <Link href="/(tabs)/capture/ideas" asChild>
        <Pressable style={styles.shelf} accessibilityLabel="Idea Quarantine"
          accessibilityHint={ideaCount === 1 ? "1 saved idea" : `${ideaCount} saved ideas`}>
          <View style={styles.shelfIcon}><Lightbulb size={20} color={colors.primary} /></View>
          <View style={styles.shelfText}>
            <Text style={styles.heading}>Idea Quarantine</Text>
            <Text style={styles.detail}>{ideaCount === 1 ? "1 saved idea" : `${ideaCount} saved ideas`}</Text>
          </View>
          <CaretRight size={16} color={colors.mutedForeground} />
        </Pressable>
      </Link>
    </CommandPage>
  );
}

const styles = StyleSheet.create({
  capture: { marginTop: 8 },
  shelf: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
    marginTop: 20,
    minHeight: 64,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  shelfIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.secondary },
  shelfText: { flex: 1, gap: 2 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13 },
});
