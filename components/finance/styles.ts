import { StyleSheet } from "react-native";
import { colors, fonts } from "@/constants/theme";

export const financeStyles = StyleSheet.create({
  content: { gap: 12, marginTop: 20 },
  panel: { gap: 10, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  header: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  columns: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  metric: { flex: 1, minWidth: 116, gap: 4 },
  heading: { color: colors.foreground, fontSize: 16, fontFamily: fonts.semibold },
  headline: { color: colors.foreground, fontSize: 29, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  value: { color: colors.foreground, fontSize: 15, fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  detail: { color: colors.mutedForeground, fontSize: 13, lineHeight: 19, fontFamily: fonts.regular },
  alert: { color: "#F2A6A2", fontSize: 13, lineHeight: 19, fontFamily: fonts.medium },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowMain: { flex: 1, gap: 4 },
});
