import { ArrowLeft } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { useRouter, type Href } from "expo-router";
import { colors, fonts } from "@/constants/theme";

export default function BackLink({
  label = "Back",
  style,
  fallback,
}: {
  label?: string;
  style?: StyleProp<ViewStyle>;
  fallback?: Href;
}) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" onPress={() => {
      if (fallback && !router.canGoBack()) router.replace(fallback);
      else router.back();
    }} style={[styles.back, style]}>
      <ArrowLeft size={14} color={colors.mutedForeground} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    minHeight: 44,
    minWidth: 44,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 28,
  },
  label: {
    flexShrink: 1,
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.regular,
  },
});
