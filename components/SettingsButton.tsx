import { Gear } from "phosphor-react-native";
import { Pressable, StyleSheet } from "react-native";
import { useRouter, useSegments } from "expo-router";
import { colors } from "@/constants/theme";

function fromLabel(segments: readonly string[]) {
  if (segments[0] === "project") return "Project";
  const tabs = segments.indexOf("(tabs)");
  const tab = tabs >= 0 ? segments[tabs + 1] : segments[0];
  const names = { plan: "Plan", capture: "Capture", life: "Life", review: "Review" };
  return names[tab as keyof typeof names] ?? "Today";
}

export default function SettingsButton() {
  const router = useRouter();
  const segments = useSegments();
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: "/settings",
          params: { from: fromLabel(segments) },
        })
      }
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      style={styles.button}
    >
      <Gear size={20} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
