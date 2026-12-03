import type { ReactNode } from "react";
import type { Href } from "expo-router";
import { ScrollView, StyleSheet, type ScrollViewProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ScreenHead from "@/components/ScreenHead";
import useFloatingTabMetrics from "@/components/useFloatingTabMetrics";
import { Subtitle, Title } from "@/components/Type";
import { colors } from "@/constants/theme";

export default function CommandPage({
  title,
  subtitle,
  kicker = "Limiqo",
  parent,
  keyboardDismissMode,
  children,
}: {
  title: string;
  subtitle?: string;
  kicker?: string;
  parent?: Href;
  keyboardDismissMode?: ScrollViewProps["keyboardDismissMode"];
  children: ReactNode;
}) {
  const { clearance } = useFloatingTabMetrics();
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={keyboardDismissMode} automaticallyAdjustKeyboardInsets={Boolean(keyboardDismissMode)}>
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
  },
});
