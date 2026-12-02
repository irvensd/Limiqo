import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BackLink from "@/components/BackLink";
import { fieldStyles } from "@/components/fields";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import StorageNotice from "@/components/StorageNotice";
import { SectionLabel, Subtitle, Title } from "@/components/Type";
import { colors, fonts } from "@/constants/theme";
import { encodeBackup, forToday, readBackup, type ImportPreview } from "@/lib/persistence/backup";
import { readCloudPlanner } from "@/lib/persistence/cloud-import";
import { readDeviceSnapshots, type DeviceSnapshot } from "@/lib/persistence/legacy";
import { useStore } from "@/lib/store";
import { canImportFromCloud } from "@/lib/supabase";

type Pending = {
  title: string;
  preview: ImportPreview;
  source?: string;
};

export default function PlannerDataScreen() {
  const router = useRouter();
  const { state, now, importedSources, recovery, applyImport } = useStore();
  const [deviceLists, setDeviceLists] = useState<DeviceSnapshot[] | null>(null);
  const [deviceError, setDeviceError] = useState(false);
  const [backupText, setBackupText] = useState("");
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [cloudError, setCloudError] = useState("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    let active = true;
    readDeviceSnapshots().then(
      (snapshots) => { if (active) setDeviceLists(snapshots); },
      () => { if (active) setDeviceError(true); },
    );
    return () => { active = false; };
  }, []);

  function previewBackup(raw: string, title: string) {
    setProblem("");
    setMessage("");
    try {
      setPending({ title, preview: readBackup(raw) });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn’t read the backup.");
    }
  }

  async function exportBackup() {
    const raw = encodeBackup(state);
    setProblem("");
    setMessage("");
    try {
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "limiqo-backup.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await Share.share({ title: "Limiqo backup", message: raw });
      }
    } catch {
      setProblem("Couldn’t export this backup. Try again.");
    }
  }

  async function previewCloud() {
    if (cloudBusy || !email.trim() || !password) return;
    setCloudBusy(true);
    setCloudError("");
    try {
      const source = await readCloudPlanner(email.trim(), password);
      if (importedSources.includes(source.source)) {
        setCloudError("Lists from this account were already imported.");
        return;
      }
      setCloudOpen(false);
      setPending({ title: "Cloud lists", ...source });
    } catch (error) {
      setCloudError(error instanceof Error ? error.message : "Couldn’t read cloud lists.");
    } finally {
      setCloudBusy(false);
      setPassword("");
    }
  }

  async function importLists(mode: "merge" | "replace") {
    if (!pending || busy) return;
    setBusy(true);
    const saved = await applyImport({ ...pending, mode });
    setBusy(false);
    if (!saved) return;
    setPending(null);
    setBackupText("");
    setProblem("");
    if (!state.user.onboarded) {
      router.replace(pending.preview.state.user.onboarded ? "/(tabs)/today" : "/");
    } else {
      setMessage(mode === "merge" ? "Lists merged." : "Planner restored.");
    }
  }

  const preview = pending ? forToday(pending.preview, now) : null;
  const plans = preview?.state.career.studyPlans ?? [];
  const readingItems = plans.filter(({ kind }) => kind === "reading").length;
  const languageGoals = plans.filter(({ kind }) => kind === "language").length;
  const studyPlans = plans.length - readingItems - languageGoals;
  const plannerExists = state.user.onboarded || state.projects.length > 0 || state.goals.length > 0
    || state.tasks.length > 0 || state.ideas.length > 0;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <BackLink label={state.user.onboarded ? "Settings" : "Welcome"} fallback={state.user.onboarded ? "/settings" : "/"} />
        <Title>Planner data</Title>
        <Subtitle>Bring in existing lists or keep a copy of this planner.</Subtitle>
        <StorageNotice />
        {message ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{message}</Text> : null}

        <View style={styles.section}>
          <SectionLabel>Existing lists</SectionLabel>
          {deviceError ? <Text style={styles.body}>Couldn’t look up lists from the earlier app.</Text> : null}
          {deviceLists?.length === 0 ? <Text style={styles.body}>No earlier lists found on this device.</Text> : null}
          {deviceLists?.map((item) => {
            const imported = importedSources.includes(item.source);
            return (
              <View style={styles.source} key={item.source}>
                <Text style={styles.sourceName}>{item.name}</Text>
                {imported ? <Text style={styles.body}>Imported</Text> : item.preview ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => item.preview && setPending({ title: item.name, preview: item.preview, source: item.source })}
                  >
                    <Text style={styles.link}>Preview lists</Text>
                  </Pressable>
                ) : <Text style={styles.body}>These lists couldn’t be read. The original copy is still on this device.</Text>}
              </View>
            );
          })}
          {canImportFromCloud ? (
            <PrimaryButton label="Read old cloud lists" showPlus={false} onPress={() => {
              setCloudError("");
              setCloudOpen(true);
            }} />
          ) : null}
        </View>

        <View style={styles.section}>
          <SectionLabel>Backup</SectionLabel>
          <PrimaryButton label="Export backup" showPlus={false} onPress={exportBackup} />
          {recovery ? (
            <Pressable accessibilityRole="button" onPress={() => previewBackup(recovery, "Before the last import")}>
              <Text style={styles.link}>Restore the planner from before the last import</Text>
            </Pressable>
          ) : null}
          <Text style={styles.body}>To restore a backup, open its JSON and paste it here.</Text>
          <TextInput
            multiline
            accessibilityLabel="Backup JSON"
            placeholder="Paste backup JSON"
            placeholderTextColor={colors.mutedForeground}
            style={[fieldStyles.input, fieldStyles.multiline]}
            value={backupText}
            onChangeText={(text) => {
              setBackupText(text);
              setProblem("");
            }}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <PrimaryButton label="Preview backup" showPlus={false} onPress={() => previewBackup(backupText, "Limiqo backup")} />
          {problem ? <Text accessibilityRole="alert" style={styles.body}>{problem}</Text> : null}
        </View>
      </ScrollView>

      <FormModal
        title="Planner data"
        heading={pending?.title ?? "Import preview"}
        open={Boolean(pending)}
        onClose={() => { if (!busy) setPending(null); }}
      >
        {preview ? (
          <View style={styles.preview}>
            <Text style={styles.body}>
              {preview.state.projects.length} projects · {preview.state.goals.length} goals ·{" "}
              {preview.state.tasks.length} steps · {preview.state.ideas.length} ideas
            </Text>
            {preview.state.career.objectives.length || preview.state.career.certifications.length
              || preview.state.career.jobApplications.length || studyPlans ? (
              <Text style={styles.body}>
                {preview.state.career.objectives.length} career objectives · {preview.state.career.certifications.length} certifications ·{" "}
                {preview.state.career.jobApplications.length} applications · {studyPlans} study plans
              </Text>
            ) : null}
            {readingItems || languageGoals ? (
              <Text style={styles.body}>{readingItems} reading items · {languageGoals} language goals</Text>
            ) : null}
            {preview.state.portfolio.entries.length ? (
              <Text style={styles.body}>{preview.state.portfolio.entries.length} portfolio entries</Text>
            ) : null}
            {preview.state.milestones.length ? (
              <Text style={styles.body}>{preview.state.milestones.length} milestones</Text>
            ) : null}
            {preview.state.fitness.routines.length || preview.state.fitness.workouts.length || preview.state.fitness.weighIns.length ? (
              <Text style={styles.body}>{preview.state.fitness.routines.length} workout routines · {preview.state.fitness.workouts.length} workouts · {preview.state.fitness.weighIns.length} weigh-ins</Text>
            ) : null}
            {preview.state.nutrition.meals.length ? (
              <Text style={styles.body}>{preview.state.nutrition.meals.length} planned meals</Text>
            ) : null}
            {preview.state.reviewHistory.saved.length ? (
              <Text style={styles.body}>{preview.state.reviewHistory.saved.length} saved {preview.state.reviewHistory.saved.length === 1 ? "review" : "reviews"}</Text>
            ) : null}
            {preview.state.personal.items.length || preview.state.personal.notes.length ? (
              <Text style={styles.body}>{preview.state.personal.items.length} Personal items · {preview.state.personal.notes.length} personal notes</Text>
            ) : null}
            {preview.state.faith.readingPlans.length || preview.state.faith.prayers.length || preview.state.faith.studies.length || preview.state.faith.commitments.length ? (
              <Text style={styles.body}>{preview.state.faith.readingPlans.length} reading plans · {preview.state.faith.prayers.length} prayers · {preview.state.faith.studies.length} study entries · {preview.state.faith.commitments.length} ministry commitments</Text>
            ) : null}
            {preview.notes.map((note) => <Text key={note} style={styles.body}>{note}</Text>)}
            {plannerExists ? (
              <Text style={styles.body}>
                Merging adds new records and keeps this device’s version of matching records.
                Replacing uses the selected lists. Either option saves a copy of your current planner here.
              </Text>
            ) : null}
            {busy ? <Text accessibilityLiveRegion="polite" style={styles.body}>Saving lists…</Text> : (
              <View style={styles.actions}>
                {plannerExists && pending?.source ? (
                  <PrimaryButton label="Merge lists" showPlus={false} onPress={() => importLists("merge")} />
                ) : null}
                <PrimaryButton
                  label={plannerExists ? "Replace planner" : "Import lists"}
                  showPlus={false}
                  onPress={() => importLists("replace")}
                />
                <Pressable accessibilityRole="button" onPress={() => setPending(null)}>
                  <Text style={styles.link}>Cancel</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}
      </FormModal>

      <FormModal
        title="Earlier account"
        heading="Import cloud lists"
        open={cloudOpen}
        onClose={() => {
          if (cloudBusy) return;
          setCloudOpen(false);
          setPassword("");
        }}
      >
        <View style={styles.preview}>
          <Text style={styles.body}>Sign in to read your previous lists from Supabase. Your planner stays on this device.</Text>
          <TextInput
            accessibilityLabel="Account email"
            placeholder="Email"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            style={fieldStyles.input}
          />
          <TextInput
            accessibilityLabel="Account password"
            placeholder="Password"
            placeholderTextColor={colors.mutedForeground}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            style={fieldStyles.input}
            onSubmitEditing={previewCloud}
          />
          {cloudError ? <Text accessibilityRole="alert" style={styles.body}>{cloudError}</Text> : null}
          {cloudBusy ? <Text accessibilityLiveRegion="polite" style={styles.body}>Reading cloud lists…</Text> : (
            <PrimaryButton label="Preview cloud lists" showPlus={false} onPress={previewCloud} />
          )}
        </View>
      </FormModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  page: { paddingHorizontal: 24, paddingVertical: 24 },
  section: { marginTop: 28, gap: 14 },
  source: { gap: 6, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 12 },
  sourceName: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 16 },
  body: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  preview: { gap: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: 10 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  feedback: { color: colors.primary, fontFamily: fonts.medium, fontSize: 14, marginTop: 14 },
});
