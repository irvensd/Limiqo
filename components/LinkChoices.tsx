import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts } from "@/constants/theme";

export default function LinkChoices({ items, selected, onChange, prefix }: {
  items: { id: string; label: string }[]; selected: string[]; onChange: (ids: string[]) => void; prefix: string;
}) {
  return items.map(({ id, label }) => {
    const checked = selected.includes(id);
    return (
      <Pressable style={styles.row} key={id} accessibilityRole="checkbox" accessibilityLabel={prefix + " " + label}
        aria-checked={checked} onPress={() => onChange(checked ? selected.filter((candidate) => candidate !== id) : [...selected, id])}>
        <Text style={styles.label}>{checked ? "✓ " : "+ "}{label}</Text>
      </Pressable>
    );
  });
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  label: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
});
