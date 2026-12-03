import { Plus } from "phosphor-react-native";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts } from "@/constants/theme";

export default function PrimaryButton({
  label,
  onPress,
  showPlus = true,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  showPlus?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.pressed]}>
      {showPlus ? <Plus size={16} color={colors.primaryForeground} /> : null}
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: "flex-start",
    minHeight: 44,
    maxWidth: "100%",
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pressed: {
    opacity: 0.88,
  },
  label: {
    flexShrink: 1,
    color: colors.primaryForeground,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
});
