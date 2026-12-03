import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Wordmark } from "@/components/Brand";
import { colors, fonts } from "@/constants/theme";
import StorageNotice from "@/components/StorageNotice";
import { useStore } from "@/lib/store";

export default function WelcomeScreen() {
  const router = useRouter();
  const { state, dispatch, ready } = useStore();
  const [name, setName] = useState(state.user.name);

  if (!ready) return null;
  if (state.user.onboarded) {
    return <Redirect href="/(tabs)/today" />;
  }

  async function enter() {
    const next = name.trim();
    if (!next) return;
    await dispatch({ type: "complete-onboarding", name: next });
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Wordmark width={156} />

          <View style={styles.body}>
            <Text accessibilityRole="header" style={styles.headline}>Save tasks and ideas.</Text>
            <Text style={styles.lede}>Choose up to three priorities for Today.</Text>
            <Text style={styles.nameLabel}>What should we call you?</Text>
            <TextInput
              accessibilityLabel="Your name"
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor={colors.mutedForeground}
              style={styles.nameInput}
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={enter}
            />

            <StorageNotice />
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={!name.trim()}
                onPress={enter}
                style={[styles.cta, !name.trim() && styles.ctaOff]}
              >
                <Text style={styles.ctaText}>Begin</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.restoreTarget} onPress={() => router.push("/data")}>
                <Text style={styles.restore}>Bring over existing lists</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  page: {
    flexGrow: 1,
    alignSelf: "center",
    width: "100%",
    maxWidth: 520,
    paddingHorizontal: 28,
    paddingTop: 12,
    paddingBottom: 24,
  },
  body: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: 24,
  },
  headline: {
    color: colors.foreground,
    fontSize: 40,
    lineHeight: 44,
    fontFamily: fonts.semibold,
    letterSpacing: -1.4,
    marginBottom: 16,
  },
  lede: {
    color: colors.mutedForeground,
    fontSize: 16,
    lineHeight: 24,
    fontFamily: fonts.regular,
    marginBottom: 28,
  },
  nameLabel: {
    color: colors.mutedForeground,
    fontSize: 13,
    fontFamily: fonts.regular,
    marginBottom: 8,
  },
  nameInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    color: colors.foreground,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: fonts.regular,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center", marginTop: 12 },
  restoreTarget: { minHeight: 44, maxWidth: "100%", justifyContent: "center" },
  restore: { color: colors.primary, fontFamily: fonts.medium, fontSize: 14 },
  cta: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 13,
  },
  ctaOff: { opacity: 0.4 },
  ctaText: {
    color: colors.primaryForeground,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
});
