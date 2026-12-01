import type { ReactNode } from "react";
import type { Href } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ScreenHead from "@/components/ScreenHead";
import { Subtitle, Title } from "@/components/Type";
import { colors, floatingTab } from "@/constants/theme";

export default function CommandPage({
  title,
  subtitle,
  kicker = "Limiqo",
  parent,
  children,
}: {
  title: string;
  subtitle?: string;
  kicker?: string;
  parent?: Href;
  children: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHead kicker={kicker} parent={parent} />
        <Title>{title}</Title>
        {subtitle ? <Subtitle>{subtitle}</Subtitle> : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 720,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: floatingTab.clearance,
  },
});
