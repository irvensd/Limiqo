import { useState } from "react";
import { Link, type Href } from "expo-router";
import { ArrowUpRight, Barbell, BookOpen, Briefcase, CaretRight, ForkKnife, GraduationCap, NotePencil, PencilSimple, Stack, Target, Wallet } from "phosphor-react-native";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colorForArea, colors, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const lifeViews = ["Tools", "Workspaces"] as const;

const toolGroups = [
  {
    title: "Money & work",
    tools: [
      { title: "Finance", detail: "Transactions, bills, budgets, and savings", href: "/finance", Icon: Wallet },
      { title: "Career", detail: "Career goals, certifications, and applications", href: "/career", Icon: Briefcase },
      { title: "Business portfolio", detail: "Ventures, products, and weekly capacity", href: "/portfolio", Icon: Stack },
      { title: "Milestones", detail: "Target dates and what’s due next", href: "/milestones", Icon: Target },
    ],
  },
  {
    title: "Health & personal",
    tools: [
      { title: "Fitness", detail: "Workouts, routines, and body weight", href: "/fitness", Icon: Barbell },
      { title: "Nutrition", detail: "Meal plans, nutrition targets, and groceries", href: "/nutrition", Icon: ForkKnife },
      { title: "Faith", detail: "Reading, prayer, study, and ministry", href: "/faith", Icon: BookOpen },
      { title: "Personal", detail: "Appointments, routines, and follow-ups", href: "/personal", Icon: NotePencil },
      { title: "Learning", detail: "Study plans, reading, and language goals", href: "/learning", Icon: GraduationCap },
    ],
  },
] satisfies { title: string; tools: { title: string; detail: string; href: Href; Icon: typeof Wallet }[] }[];

const starterNames = ["Work", "Career", "Business", "Fitness", "Faith", "Personal", "Learning"];

export default function LifeScreen() {
  const { state, dispatch } = useStore();
  const { say } = useUI();
  const [view, setView] = useState<(typeof lifeViews)[number]>("Tools");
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
      <CommandPage title="Life" subtitle="Open a tool or organize tasks, projects, and ideas in Workspaces.">
        <View accessibilityRole="tablist" accessibilityLabel="Life views" style={styles.views}>
          {lifeViews.map((item) => (
            <Pressable
              key={item}
              accessibilityRole="tab"
              aria-selected={view === item}
              onPress={() => setView(item)}
              style={({ pressed }) => [styles.view, view === item && styles.selectedView, pressed && styles.pressed]}
            >
              <Text style={[styles.viewLabel, view === item && styles.selectedLabel]}>{item}</Text>
            </Pressable>
          ))}
        </View>
        {view === "Tools" ? (
          <View style={styles.tools}>
            {toolGroups.map((group) => (
              <View key={group.title} style={styles.group}>
                <Text accessibilityRole="header" style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.panel}>
                  {group.tools.map(({ title, detail, href, Icon }, index) => (
                    <Link key={href} href={href} asChild>
                      <Pressable
                        accessibilityLabel={title}
                        accessibilityHint={detail}
                        style={index > 0 ? styles.toolSeparated : styles.tool}
                      >
                        <View style={styles.glyph}>
                          <Icon size={21} color={colors.primary} />
                        </View>
                        <View style={styles.toolText}>
                          <Text style={styles.name}>{title}</Text>
                          <Text style={styles.detail}>{detail}</Text>
                        </View>
                        <CaretRight size={16} color={colors.mutedForeground} />
                      </Pressable>
                    </Link>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View>
            <View style={styles.heading}>
              <PrimaryButton label="New workspace" onPress={() => openEditor()} />
            </View>
            {visibleAreas.length === 0 ? (
              <Text style={styles.detail}>
                {hiddenAreas.length ? "All workspaces are hidden. Open Hidden workspaces to show one." : "Create a workspace to group related tasks, projects, and ideas."}
              </Text>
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
          </View>
        )}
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

const toolRow = {
  minHeight: 66,
  paddingVertical: 10,
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
} as const;

const styles = StyleSheet.create({
  views: { marginTop: 24, flexDirection: "row", padding: 4, gap: 4, borderRadius: 24, backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.border },
  view: { flex: 1, minHeight: 44, paddingHorizontal: 8, justifyContent: "center", alignItems: "center", borderRadius: 20 },
  selectedView: { backgroundColor: colors.secondary },
  viewLabel: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 15, textAlign: "center" },
  selectedLabel: { color: colors.foreground, fontFamily: fonts.semibold },
  pressed: { opacity: 0.76 },
  tools: { marginTop: 24, gap: 24 },
  group: { gap: 10 },
  groupTitle: { color: colors.mutedForeground, fontFamily: fonts.semibold, fontSize: 14, paddingHorizontal: 2 },
  panel: { borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  tool: toolRow,
  toolSeparated: { ...toolRow, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  glyph: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondary },
  toolText: { flex: 1, gap: 3 },
  heading: { alignItems: "flex-end", marginTop: 18, marginBottom: 14 },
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
