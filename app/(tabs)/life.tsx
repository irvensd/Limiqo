import { useState } from "react";
import { Link } from "expo-router";
import { ArrowUpRight, BookOpen, Briefcase, ForkKnife, NotePencil, PencilSimple, Stack, Target, Wallet } from "phosphor-react-native";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colorForArea, colors, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const starterNames = ["Work", "Career", "Business", "Fitness", "Faith", "Personal", "Learning"];

export default function LifeScreen() {
  const { state, dispatch } = useStore();
  const { say } = useUI();
  const [editor, setEditor] = useState<{ area?: string } | null>(null);
  const [name, setName] = useState("");
  const [shown, setShown] = useState(true);
  const [problem, setProblem] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const hidden = new Set(state.hiddenAreas);
  const visibleAreas = state.areas.filter((area) => !hidden.has(area));
  const hiddenAreas = state.areas.filter((area) => hidden.has(area));
  const starterChoices = starterNames.filter((starter) =>
    !state.areas.some((area) => area.toLowerCase() === starter.toLowerCase()),
  );

  function openEditor(area?: string) {
    setName(area ?? "");
    setShown(!area || !hidden.has(area));
    setProblem("");
    setEditor({ area });
  }

  async function save() {
    if (!editor) return;
    const title = name.trim();
    if (!title) {
      setProblem("Enter a workspace name.");
      return;
    }
    if (state.areas.some((area) => area !== editor.area && area.toLowerCase() === title.toLowerCase())) {
      setProblem("A workspace with this name already exists.");
      return;
    }
    const saved = await dispatch(editor.area
      ? { type: "update-area", area: editor.area, name: title, hidden: !shown }
      : { type: "add-area", name: title });
    if (!saved) return;
    say(editor.area ? "Workspace updated." : "Workspace created.");
    setEditor(null);
  }

  return (
    <>
      <CommandPage title="Life" subtitle="Group tasks, goals, projects, and ideas by the areas of your life.">
        <Link href="/finance" asChild>
          <Pressable style={styles.finance}>
            <Wallet size={24} color={colors.primary} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Finance</Text>
              <Text style={styles.detail}>Income, expenses, and monthly totals</Text>
            </View>
            <ArrowUpRight size={16} color={colors.primary} />
          </Pressable>
        </Link>
        <Link href="/career" asChild>
          <Pressable style={styles.career}>
            <Briefcase size={24} color={colors.accent} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Career</Text>
              <Text style={styles.detail}>Objectives, salary goals, and certifications</Text>
            </View>
            <ArrowUpRight size={16} color={colors.accent} />
          </Pressable>
        </Link>
        <Link href="/portfolio" asChild>
          <Pressable style={styles.career}>
            <Stack size={24} color={colors.primary} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Business portfolio</Text>
              <Text style={styles.detail}>Ventures, products, and weekly capacity</Text>
            </View>
            <ArrowUpRight size={16} color={colors.primary} />
          </Pressable>
        </Link>
        <Link href="/milestones" asChild>
          <Pressable style={styles.career}>
            <Target size={24} color={colors.accent} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Milestones</Text>
              <Text style={styles.detail}>Target dates and what’s due next</Text>
            </View>
            <ArrowUpRight size={16} color={colors.accent} />
          </Pressable>
        </Link>
        <Link href="/fitness" asChild>
          <Pressable style={styles.career}>
            <Target size={24} color={colors.primary} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Fitness</Text>
              <Text style={styles.detail}>Workout routines, logs, and body weight</Text>
            </View>
            <ArrowUpRight size={16} color={colors.primary} />
          </Pressable>
        </Link>
        <Link href="/nutrition" asChild>
          <Pressable style={styles.career}>
            <ForkKnife size={24} color={colors.accent} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Nutrition</Text>
              <Text style={styles.detail}>Daily targets, weekly meals, and groceries</Text>
            </View>
            <ArrowUpRight size={16} color={colors.accent} />
          </Pressable>
        </Link>
        <Link href="/faith" asChild>
          <Pressable style={styles.career}>
            <BookOpen size={24} color={colors.primary} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Faith</Text>
              <Text style={styles.detail}>Reading, prayer, study, and ministry</Text>
            </View>
            <ArrowUpRight size={16} color={colors.primary} />
          </Pressable>
        </Link>
        <Link href="/personal" asChild>
          <Pressable accessibilityLabel="Personal" style={styles.career}>
            <NotePencil size={24} color={colors.accent} />
            <View style={styles.financeText}>
              <Text style={styles.name}>Personal</Text>
              <Text style={styles.detail}>Appointments, routines, follow-ups, and notes</Text>
            </View>
            <ArrowUpRight size={16} color={colors.accent} />
          </Pressable>
        </Link>
        <View style={styles.heading}>
          <SectionLabel>Workspaces</SectionLabel>
          <PrimaryButton label="New workspace" onPress={() => openEditor()} />
        </View>
        {visibleAreas.length === 0 ? (
          <Text style={styles.detail}>All workspaces are hidden. Open Hidden workspaces to show one.</Text>
        ) : null}
        <View style={styles.list}>
          {visibleAreas.map((area) => {
            const tasks = state.tasks.filter((task) => task.area === area && !task.done).length;
            const projects = state.projects.filter((project) => project.area === area && project.status === "active").length;
            const ideas = state.ideas.filter((idea) => idea.area === area && idea.status !== "archived").length;
            return (
              <View key={area} style={styles.card}>
                <View style={styles.cardHead}>
                  <View style={styles.cardTitle}>
                    <View style={[styles.dot, { backgroundColor: colorForArea(area) }]} />
                    <Text style={styles.name}>{area}</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Configure ${area}`}
                    style={styles.config} onPress={() => openEditor(area)}>
                    <PencilSimple size={18} color={colors.mutedForeground} />
                  </Pressable>
                </View>
                <Text style={styles.detail}>{tasks} open {tasks === 1 ? "task" : "tasks"} · {projects} active {projects === 1 ? "project" : "projects"}</Text>
                <View style={styles.links}>
                  <Link href={{ pathname: "/(tabs)/plan", params: { area } }} asChild>
                    <Pressable accessibilityLabel={`Open plan for ${area}`} style={styles.link}>
                      <Text style={styles.linkText}>Open plan</Text>
                      <ArrowUpRight size={14} color={colors.primary} />
                    </Pressable>
                  </Link>
                  <Link href={{ pathname: "/(tabs)/capture/ideas", params: { area } }} asChild>
                    <Pressable accessibilityLabel={`View ideas for ${area}`} style={styles.link}>
                      <Text style={styles.linkText}>{ideas} {ideas === 1 ? "idea" : "ideas"}</Text>
                      <ArrowUpRight size={14} color={colors.primary} />
                    </Pressable>
                  </Link>
                </View>
              </View>
            );
          })}
        </View>
        {hiddenAreas.length ? (
          <View style={styles.hiddenGroup}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHidden }} onPress={() => setShowHidden(!showHidden)}>
              <Text style={styles.linkText}>Hidden workspaces ({hiddenAreas.length})</Text>
            </Pressable>
            {showHidden && hiddenAreas.map((area) => (
              <Pressable key={area} accessibilityRole="button" accessibilityLabel={`Configure ${area}`}
                onPress={() => openEditor(area)} style={styles.hiddenRow}>
                <Text style={styles.name}>{area}</Text>
                <PencilSimple size={18} color={colors.mutedForeground} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </CommandPage>
      <FormModal title="Life" heading={editor?.area ? "Configure workspace" : "New workspace"}
        open={editor !== null} onClose={() => setEditor(null)}>
        <Text style={fieldStyles.label}>Workspace name</Text>
        <TextInput
          accessibilityLabel="Workspace name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setProblem("");
          }}
          placeholder="e.g. Learning"
          placeholderTextColor={colors.mutedForeground}
          style={fieldStyles.input}
        />
        {problem ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{problem}</Text> : null}
        {editor?.area ? (
          <View style={styles.visibility}>
            <View style={styles.visibilityText}>
              <Text style={styles.name}>Show in Life</Text>
              <Text style={styles.detail}>Hidden workspaces are still available in Plan.</Text>
            </View>
            <Switch accessibilityLabel="Show in Life" value={shown} onValueChange={setShown}
              trackColor={{ false: colors.muted, true: colors.primary }} />
          </View>
        ) : starterChoices.length ? (
          <View>
            <Text style={fieldStyles.label}>Starting points</Text>
            <FilterChoices label="Workspace suggestions" choices={starterChoices.map((title) => ({ value: title, title }))}
              value={name} onChange={(value) => { setName(value); setProblem(""); }} />
          </View>
        ) : null}
        <SheetActions confirmLabel={editor?.area ? "Save workspace" : "Create workspace"} onCancel={() => setEditor(null)} onConfirm={save} />
      </FormModal>
    </>
  );
}

const styles = StyleSheet.create({
  finance: { marginTop: 24, padding: 16, gap: 12, flexDirection: "row", alignItems: "center", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  financeText: { flex: 1, gap: 3 },
  career: { marginTop: 12, padding: 16, gap: 12, flexDirection: "row", alignItems: "center", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 24, marginBottom: 14 },
  list: { gap: 12 },
  card: { borderColor: colors.border, borderWidth: 1, backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 5, gap: 4 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "space-between" },
  cardTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  config: { width: 44, height: 44, alignItems: "flex-end", justifyContent: "center" },
  links: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  link: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 5 },
  linkText: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
  visibility: { flexDirection: "row", gap: 12, alignItems: "center", marginTop: 20 },
  visibilityText: { flex: 1, gap: 4 },
  hiddenGroup: { marginTop: 24, gap: 12 },
  hiddenRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 12, borderRadius: 10, backgroundColor: colors.secondary },
});
