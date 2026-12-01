import { Link } from "expo-router";
import { ArrowUpRight } from "phosphor-react-native";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts } from "@/constants/theme";
import type { MilestoneScope } from "@/lib/milestones";

export default function MilestoneLink({ scope, owner }: { scope: MilestoneScope; owner: string }) {
  const params = scope.kind === "career" ? { kind: scope.kind } : { kind: scope.kind, owner: scope.id };
  return (
    <Link href={{ pathname: "/milestones", params }} asChild>
      <Pressable accessibilityLabel={"Milestones for " + owner} style={styles.link}>
        <Text style={styles.text}>Milestones</Text>
        <ArrowUpRight size={14} color={colors.primary} />
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", minHeight: 44, gap: 6 },
  text: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
