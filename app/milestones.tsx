import { useState } from "react";
import { Link, Redirect, useLocalSearchParams, type Href } from "expo-router";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import LinkChoices from "@/components/LinkChoices";
import ProgressBar from "@/components/ProgressBar";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { localDateKey, uid } from "@/lib/helpers";
import { groupMilestones, milestoneOwners, milestoneProgress, milestoneScopes, readMilestone,
  sameMilestoneScope, type Milestone, type MilestoneKind, type MilestoneScope } from "@/lib/milestones";
import { formatCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";

const scopeOptions = [...milestoneScopes, { value: "none", title: "No linked record" }] as const;
const filters = [
  { value: "all", title: "All" }, { value: "open", title: "Open" }, { value: "completed", title: "Completed" },
] as const;
type Owners = ReturnType<typeof milestoneOwners>;

function scopeLabel(scope: MilestoneScope | null, owners: Owners): string {
  if (!scope) return "No linked record";
  if (scope.kind === "career") return "Career portfolio";
  return owners[scope.kind].find(({ id }) => id === scope.id)?.title ?? "No linked record";
}

function parentLink(scope?: MilestoneScope): Href {
  if (scope?.kind === "project") return { pathname: "/project/[id]", params: { id: scope.id } };
  if (scope?.kind === "portfolio") return "/portfolio";
  return scope ? "/career" : "/(tabs)/life";
}

export default function MilestonesScreen() {
  const { state, dispatch, now } = useStore();
  const { kind, owner } = useLocalSearchParams<{ kind?: string; owner?: string }>();
  const [editor, setEditor] = useState<Milestone | "new" | null>(null);
  const [filter, setFilter] = useState<(typeof filters)[number]["value"]>("all");
  if (!state.user.onboarded) return <Redirect href="/" />;

  const owners = milestoneOwners(state);
  const category = milestoneScopes.find(({ value }) => value === kind)?.value;
  const scope: MilestoneScope | undefined = category === "career" ? { kind: category }
    : category && owner && owners[category].some(({ id }) => id === owner) ? { kind: category, id: owner } : undefined;
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const today = localDateKey(now);
  const milestones = scope ? state.milestones.filter((item) => sameMilestoneScope(item.scope, scope)) : state.milestones;
  const { overdue, upcoming, completed } = groupMilestones(milestones, tasks, today);
  const nextMilestone = overdue[0] ?? upcoming[0];
  const groups = [
    { title: "Overdue", items: filter === "completed" ? [] : overdue },
    { title: "Due next", items: filter === "completed" ? [] : upcoming },
    { title: "Completed", items: filter === "open" ? [] : completed },
  ];

  return (
    <>
      <LifeToolPage title="Milestones" kicker={scope ? scopeLabel(scope, owners) : "Life"} parent={parentLink(scope)}
        action={{ label: "Add milestone", onPress: () => setEditor("new") }}
        attention={{ title: overdue.length ? "Overdue milestone" : "Next milestone",
          detail: nextMilestone ? nextMilestone.title + " · " + formatCalendarDay(nextMilestone.targetDate, { month: "short", day: "numeric", year: "numeric" })
            : "No open milestones." }}>
        <View style={styles.list}>
          {scope ? (
            <Link href="/milestones" replace asChild>
              <Pressable style={styles.linkButton}><Text style={styles.link}>All milestones</Text></Pressable>
            </Link>
          ) : null}
          {milestones.length ? <FilterChoices label="Milestone status" choices={filters} value={filter} onChange={setFilter} /> : null}
          {groups.every(({ items }) => items.length === 0) ? (
            <Text style={styles.detail}>{milestones.length ? "No milestones match this view." : "Set a target date and link the tasks that move a milestone forward."}</Text>
          ) : null}
          {groups.map(({ title, items }) => items.length ? (
            <View key={title} style={styles.list}>
              <SectionLabel>{title}</SectionLabel>
              {items.map((item) => {
                const { linked, finished, complete } = milestoneProgress(item, tasks);
                const date = formatCalendarDay(item.targetDate, { month: "short", day: "numeric", year: "numeric" });
                return (
                  <View key={item.id} style={styles.card}>
                    <Pressable style={styles.row} accessibilityRole="button" accessibilityLabel={"Edit milestone " + item.title} onPress={() => setEditor(item)}>
                      <Text style={styles.heading}>{item.title}</Text>
                      <PencilSimple size={17} color={colors.mutedForeground} />
                    </Pressable>
                    <Text style={styles.detail}>{scopeLabel(item.scope, owners)} · Target {date}</Text>
                    {linked.length ? (
                      <>
                        <Text style={styles.detail}>{finished} of {linked.length} tasks complete</Text>
                        <ProgressBar value={finished / linked.length * 100} />
                        {linked.map((task) => (
                          <Pressable key={task.id} style={styles.linkButton} accessibilityRole="checkbox"
                            accessibilityLabel={task.title} aria-checked={task.done}
                            onPress={() => void dispatch({ type: "toggle-task", id: task.id })}>
                            <Text style={task.done ? styles.detail : styles.value}>{task.done ? "✓ " : "○ "}{task.title}</Text>
                          </Pressable>
                        ))}
                      </>
                    ) : (
                      <View style={styles.actions}>
                        <ActionChip label={complete ? "Reopen milestone" : "Mark milestone complete"}
                          onPress={() => void dispatch({ type: "mark-milestone", id: item.id, complete: !complete })} />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          ) : null)}
        </View>
      </LifeToolPage>
      {editor ? <MilestoneEditor item={editor === "new" ? undefined : editor} initialScope={scope} today={today}
        onClose={() => setEditor(null)} /> : null}
    </>
  );
}

function MilestoneEditor({ item, initialScope, today, onClose }: {
  item?: Milestone; initialScope?: MilestoneScope; today: string; onClose: () => void;
}) {
  const { state, dispatch } = useStore();
  const startingScope = item ? item.scope : initialScope ?? { kind: "career" };
  const [title, setTitle] = useState(item?.title ?? "");
  const [date, setDate] = useState(item?.targetDate ?? today);
  const [kind, setKind] = useState<MilestoneKind | "none">(startingScope?.kind ?? "none");
  const [owner, setOwner] = useState(startingScope && startingScope.kind !== "career" ? startingScope.id : "");
  const [taskIds, setTaskIds] = useState(item?.taskIds ?? []);
  const [showTasks, setShowTasks] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const choices = kind === "career" || kind === "none" ? [] : milestoneOwners(state)[kind];

  async function save() {
    try {
      if (kind !== "career" && kind !== "none" && !choices.some(({ id }) => id === owner)) {
        throw new Error("Choose the record this milestone belongs to.");
      }
      const scope = kind === "none" ? null : kind === "career" ? { kind } : { kind, id: owner };
      const milestone = readMilestone({ id: item?.id ?? uid("milestone"), title, targetDate: date.trim(), scope,
        taskIds, markedComplete: item?.markedComplete ?? false });
      if (await dispatch({ type: "save-milestone", milestone })) onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the milestone.");
    }
  }

  return (
    <FormModal open title="Milestones" heading={removing ? "Remove milestone?" : item ? "Edit milestone" : "Add milestone"} onClose={onClose}>
      {removing && item ? (
        <>
          <Text style={styles.detail}>Remove {item.title} from Milestones. Its linked tasks will stay in Plan.</Text>
          <SheetActions confirmLabel="Remove milestone" onCancel={() => setRemoving(false)} onConfirm={async () => {
            if (await dispatch({ type: "delete-milestone", id: item.id })) onClose();
          }} />
        </>
      ) : (
        <>
          <Text style={fieldStyles.label}>Milestone name</Text>
          <TextInput accessibilityLabel="Milestone name" value={title} onChangeText={setTitle} maxLength={160} style={fieldStyles.input} />
          <Text style={fieldStyles.label}>Target date</Text>
          <TextInput accessibilityLabel="Target date" value={date} onChangeText={setDate}
            placeholder="YYYY-MM-DD" maxLength={10} autoCorrect={false} style={fieldStyles.input} />
          <Text style={fieldStyles.label}>Milestone category</Text>
          <FilterChoices label="Milestone category" choices={scopeOptions} value={kind} onChange={(value) => {
            if (value !== kind) { setKind(value); setOwner(""); }
          }} />
          {kind !== "career" && kind !== "none" ? (
            <>
              <Text style={fieldStyles.label}>Linked record</Text>
              {choices.length ? <FilterChoices label="Linked record" choices={choices.map(({ id, title }) => ({ value: id, title }))}
                value={owner} onChange={setOwner} /> : <Text style={styles.detail}>Add a record in this category first.</Text>}
            </>
          ) : null}
          <Pressable style={styles.linkButton} accessibilityRole="button" accessibilityState={{ expanded: showTasks }}
            onPress={() => setShowTasks(!showTasks)}>
            <Text style={styles.link}>Link tasks ({taskIds.length})</Text>
          </Pressable>
          {showTasks ? (
            <>
              <Text style={styles.detail}>A milestone is complete when all its linked tasks are done.</Text>
              {state.tasks.length ? (
                <LinkChoices items={state.tasks.map(({ id, title }) => ({ id, label: title }))} selected={taskIds} onChange={setTaskIds} prefix="Task" />
              ) : <Text style={styles.detail}>Add a task in Plan to link it here.</Text>}
            </>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
          <SheetActions confirmLabel="Save milestone" onCancel={onClose} onConfirm={save} />
          {item ? <Pressable style={styles.linkButton} accessibilityRole="button" onPress={() => { setError(""); setRemoving(true); }}>
            <Text style={styles.detail}>Remove milestone</Text>
          </Pressable> : null}
        </>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, marginTop: 12 },
  card: { padding: 16, gap: 8, borderRadius: 14, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14 },
  linkButton: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
