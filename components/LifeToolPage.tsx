import type { ReactNode } from "react";
import { Link, type Href } from "expo-router";
import { CaretRight } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import PrimaryButton from "@/components/PrimaryButton";
import { colors, fonts } from "@/constants/theme";

type Attention = {
  title: string;
  detail: string;
  link?: { href: Href; label: string };
};

export default function LifeToolPage({ title, kicker = "Life", parent = "/(tabs)/life", action, attention, children }: {
  title: string;
  kicker?: string;
  parent?: Href;
  action: { label: string; onPress: () => void };
  attention: Attention;
  children: ReactNode;
}) {
  return (
    <CommandPage title={title} kicker={kicker} parent={parent}>
      <View style={styles.intro}>
        <View style={styles.attention}>
          <Text accessibilityRole="header" style={styles.heading}>{attention.title}</Text>
          <Text style={styles.detail}>{attention.detail}</Text>
          {attention.link ? (
            <Link href={attention.link.href} asChild>
              <Pressable accessibilityLabel={attention.link.label} style={styles.link}>
                <Text style={styles.linkLabel}>{attention.link.label}</Text>
                <CaretRight size={15} color={colors.primary} />
              </Pressable>
            </Link>
          ) : null}
        </View>
        <PrimaryButton label={action.label} onPress={action.onPress} />
      </View>
      {children}
    </CommandPage>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: 8, gap: 12 },
  attention: { gap: 6, padding: 16, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  link: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingEnd: 8 },
  linkLabel: { flexShrink: 1, color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
