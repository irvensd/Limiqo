import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "@/constants/theme";

export const fieldStyles = StyleSheet.create({
  label: {
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.regular,
    marginBottom: 8,
    marginTop: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    color: colors.foreground,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: fonts.regular,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: "top",
  },
  hint: {
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.regular,
    marginTop: 8,
    lineHeight: 18,
  },
});

export function SheetActions({
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancelTarget}>
        <Text style={styles.cancel}>Cancel</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={async () => {
        setBusy(true);
        try {
          await onConfirm();
        } finally {
          setBusy(false);
        }
      }} style={styles.submit}>
        <Text style={styles.submitText}>{confirmLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 16,
    marginTop: 20,
  },
  cancel: {
    color: colors.mutedForeground,
    fontSize: 14,
    fontFamily: fonts.regular,
  },
  cancelTarget: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  submit: {
    minHeight: 44,
    maxWidth: "100%",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  submitText: {
    color: colors.primaryForeground,
    fontFamily: fonts.medium,
    fontSize: 14,
    textAlign: "center",
  },
});
