import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import BackLink from "@/components/BackLink";
import { Wordmark } from "@/components/Brand";
import StorageNotice from "@/components/StorageNotice";
import ConfirmSheet from "@/components/ConfirmSheet";
import { Kicker, Subtitle, Title } from "@/components/Type";
import { colors, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

export default function SettingsScreen() {
  const router = useRouter();
  const { state, dispatch } = useStore();
  const { say } = useUI();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const backLabel = typeof from === "string" && from.trim() ? from : "Today";
  const [name, setName] = useState(state.user.name);
  const [clearOpen, setClearOpen] = useState(false);
  const [needName, setNeedName] = useState(false);
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => setName(state.user.name), [state.user.name]);

  async function saveName() {
    const next = name.trim();
    if (!next) {
      setNeedName(true);
      nameRef.current?.focus();
      return;
    }
    nameRef.current?.blur();
    Keyboard.dismiss();
    setNeedName(false);
    setName(next);
    if (await dispatch({ type: "set-name", name: next })) say("Saved.");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.top}>
          <BackLink label={backLabel} style={styles.back} />
          <Wordmark width={92} />
        </View>
        <Kicker>Quiet controls</Kicker>
        <Title>Settings</Title>
        <Subtitle>Manage your profile and planner data.</Subtitle>

        <StorageNotice />
        <View style={styles.rule} />
        <Text style={styles.label}>What should we call you?</Text>
        <View style={styles.row}>
          <TextInput
            ref={nameRef}
            accessibilityLabel="Your name"
            value={name}
            onChangeText={(value) => {
              setName(value);
              setNeedName(false);
            }}
            style={styles.input}
            placeholder="Your name"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="words"
            returnKeyType="done"
            blurOnSubmit
            onSubmitEditing={saveName}
          />
          <Pressable accessibilityRole="button" onPress={saveName} style={styles.save}>
            <Text style={styles.saveText}>Save</Text>
          </Pressable>
        </View>
        {needName ? <Text accessibilityRole="alert" style={styles.nameHint}>Enter your name before saving.</Text> : null}

        <View style={styles.rule} />
        <Text style={styles.blockTitle}>On this device</Text>
        <Text style={styles.blockNote}>
          Your planner is saved on this device.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => router.push("/data")}>
          <Text style={styles.backup}>Import or back up lists</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setClearOpen(true)}>
          <Text style={styles.reset}>Clear planner on this device</Text>
        </Pressable>
      </ScrollView>
      <ConfirmSheet
        open={clearOpen}
        kicker="Settings"
        heading="Clear this planner?"
        body="This clears your current lists and the backup saved by the last import. Export a backup first if you want a copy."
        confirmLabel="Erase"
        destructive
        onClose={() => setClearOpen(false)}
        onConfirm={async () => {
          if (!await dispatch({ type: "reset" })) return;
          setClearOpen(false);
          say("Cleared.");
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  back: { marginBottom: 0 },
  label: {
    color: colors.mutedForeground,
    fontSize: 12,
    marginBottom: 10,
    fontFamily: fonts.regular,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  input: {
    flexGrow: 1,
    flexBasis: 120,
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
  save: {
    minHeight: 44,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  saveText: { color: colors.primaryForeground, fontFamily: fonts.medium },
  nameHint: {
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.regular,
    marginTop: 8,
    lineHeight: 18,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginTop: 36,
    marginBottom: 24,
  },
  blockTitle: { color: colors.foreground, fontSize: 16, fontFamily: fonts.medium, marginBottom: 8 },
  blockNote: {
    color: colors.mutedForeground,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fonts.regular,
    marginBottom: 18,
  },
  backup: { color: colors.primary, fontSize: 14, fontFamily: fonts.medium, marginBottom: 18 },
  reset: { color: colors.mutedForeground, fontSize: 14, fontFamily: fonts.regular },
});
