import { StyleSheet, Text, View } from "react-native";
import PrimaryButton from "@/components/PrimaryButton";
import { colors, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";

export default function StorageNotice() {
  const { writeError, reloadRequired, reloadPlanner } = useStore();
  if (!writeError) return null;

  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={styles.message}>{writeError}</Text>
      {reloadRequired ? <PrimaryButton label="Reload planner" showPlus={false} onPress={reloadPlanner} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { gap: 8, marginTop: 8, marginBottom: 16 },
  message: { color: colors.foreground, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
});
