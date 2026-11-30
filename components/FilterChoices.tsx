import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "@/constants/theme";

export default function FilterChoices<T extends string>({
  choices,
  value,
  onChange,
  label,
}: {
  choices: readonly { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <View accessibilityLabel={label} style={styles.group}>
      {choices.map((choice) => {
        const selected = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(choice.value)}
            style={({ pressed }) => [styles.button, selected && styles.active, pressed && styles.pressed]}
          >
            <Text style={[styles.label, selected && styles.activeLabel]}>{choice.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { opacity: 0.82 },
  label: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 13 },
  activeLabel: { color: colors.primaryForeground },
});
