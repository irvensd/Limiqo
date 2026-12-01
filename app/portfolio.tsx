import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { ArrowUpRight, PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import CaptureIdeaModal from "@/components/CaptureIdeaModal";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import LinkChoices from "@/components/LinkChoices";
import MilestoneLink from "@/components/MilestoneLink";
import PrimaryButton from "@/components/PrimaryButton";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import type { Idea, Task } from "@/lib/data";
import { uid } from "@/lib/helpers";
import { portfolioCapacityIssue, portfolioKinds, portfolioStatuses, portfolioUsage, readPortfolioEntry, readPortfolioLimits, type PortfolioEntry } from "@/lib/portfolio";
import { useStore } from "@/lib/store";

const kinds = new Map(portfolioKinds.map(({ value, title }) => [value, title]));
const statuses = new Map(portfolioStatuses.map(({ value, title }) => [value, title]));
type IdeaDraft = Pick<Idea, "title" | "description">;

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return hours ? hours + " hr" + (minutes % 60 ? " " + minutes % 60 + " min" : "") : minutes + " min";
}

function whole(value: string) {
  return /^\d+$/.test(value.trim()) ? Number(value) : NaN;
}

export default function PortfolioScreen() {
  const { state, dispatch } = useStore();
  const [editor, setEditor] = useState<PortfolioEntry | "new" | null>(null);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [ideaDraft, setIdeaDraft] = useState<IdeaDraft | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const { entries, limits } = state.portfolio;
  const usage = portfolioUsage(entries);
  const area = state.areas.find((name) => name.toLowerCase() === "business");
  const weeklyOver = limits.weeklyMinutes !== null && usage.weeklyMinutes > limits.weeklyMinutes;
  const commitmentsOver = limits.commitments !== null && usage.commitments > limits.commitments;

  return (
    <>
      <CommandPage title="Business portfolio" kicker="Life" parent="/(tabs)/life">
        <View style={styles.list}>
          <View style={styles.card}>
            <View style={[styles.row, styles.wrap]}>
              <SectionLabel>Portfolio capacity</SectionLabel>
              <ActionChip label="Set limits" onPress={() => setLimitsOpen(true)} />
            </View>
            <Text style={styles.value}>{duration(usage.weeklyMinutes)}{limits.weeklyMinutes === null ? "" : " of " + duration(limits.weeklyMinutes)} reserved per week</Text>
            <Text style={styles.detail}>{usage.commitments}{limits.commitments === null ? "" : " of " + limits.commitments} concurrent commitments</Text>
            {weeklyOver || commitmentsOver ? <Text accessibilityRole="alert" style={styles.warning}>Portfolio is over capacity. Pause a commitment or reduce its time allocation to make room.</Text> : null}
            <Text style={styles.detail}>Active and Maintenance entries count toward these limits.</Text>
          </View>
          <View style={styles.actions}>
            <PrimaryButton label="Add venture or product" onPress={() => setEditor("new")} />
            <ActionChip label="Quarantine an idea" onPress={() => setIdeaDraft({ title: "", description: "" })} />
            {area ? (
              <Link href={{ pathname: "/(tabs)/capture/ideas", params: { area } }} asChild>
                <Pressable style={styles.linkButton}><Text style={styles.link}>Review business ideas</Text></Pressable>
              </Link>
            ) : null}
          </View>
          {!entries.length ? <Text style={styles.detail}>Add a business or software product and link the work you already track in Plan.</Text> : null}
          {entries.map((entry) => {
            const projects = state.projects.filter(({ id }) => entry.projectIds.includes(id));
            const tasks = state.tasks.filter((item) => entry.taskIds.includes(item.id) || (item.projectId !== null && entry.projectIds.includes(item.projectId)));
            return (
              <View key={entry.id} style={styles.card}>
                <Pressable accessibilityRole="button" accessibilityLabel={"Edit portfolio entry " + entry.title}
                  style={styles.row} onPress={() => setEditor(entry)}>
                  <View style={styles.identity}>
                    <Text style={styles.heading}>{entry.title}</Text>
                    <Text style={styles.detail}>{kinds.get(entry.kind)} · {statuses.get(entry.status)}</Text>
                  </View>
                  <PencilSimple size={17} color={colors.mutedForeground} />
                </Pressable>
                <Text style={styles.value}>{duration(entry.weeklyMinutes)} per week</Text>
                <MilestoneLink scope={{ kind: "portfolio", id: entry.id }} owner={entry.title} />
                {entry.maintenance ? (
                  <View style={styles.group}>
                    <SectionLabel>Maintenance</SectionLabel>
                    <Text style={styles.detail}>{entry.maintenance}</Text>
                  </View>
                ) : null}
                <View style={styles.group}>
                  <SectionLabel>Linked work</SectionLabel>
                  {projects.map((project) => (
                    <Link key={project.id} href={{ pathname: "/project/[id]", params: { id: project.id } }} asChild>
                      <Pressable style={styles.linkButton}>
                        <Text style={styles.link}>{project.name}</Text><ArrowUpRight size={14} color={colors.primary} />
                      </Pressable>
                    </Link>
                  ))}
                  {tasks.map((item) => (
                    <Pressable key={item.id} style={styles.linkButton} accessibilityRole="button"
                      accessibilityLabel={"Open linked task " + item.title} onPress={() => setTask(item)}>
                      <Text style={item.done ? styles.detail : styles.value}>{item.title}{item.done ? " · Done" : ""}</Text>
                    </Pressable>
                  ))}
                  {!projects.length && !tasks.length ? <Text style={styles.detail}>No projects or tasks linked yet.</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      </CommandPage>
      {editor ? <PortfolioEditor entry={editor === "new" ? undefined : editor} onClose={() => setEditor(null)}
        onQuarantine={(draft) => { setEditor(null); setIdeaDraft(draft); }} /> : null}
      {limitsOpen ? <LimitEditor onClose={() => setLimitsOpen(false)} /> : null}
      {ideaDraft ? <CaptureIdeaModal open fixedArea={area ?? "Business"} draft={ideaDraft} onClose={() => setIdeaDraft(null)} /> : null}
      {task ? <QuickCaptureSheet task={task} onClose={() => setTask(null)} /> : null}
    </>
  );
}

function PortfolioEditor({ entry, onClose, onQuarantine }: { entry?: PortfolioEntry; onClose: () => void; onQuarantine: (draft: IdeaDraft) => void }) {
  const { state, dispatch } = useStore();
  const [title, setTitle] = useState(entry?.title ?? "");
  const [kind, setKind] = useState<PortfolioEntry["kind"]>(entry?.kind ?? "venture");
  const [status, setStatus] = useState<PortfolioEntry["status"]>(entry?.status ?? "active");
  const [minutes, setMinutes] = useState(entry?.weeklyMinutes.toString() ?? "0");
  const [maintenance, setMaintenance] = useState(entry?.maintenance ?? "");
  const [projectIds, setProjectIds] = useState(entry?.projectIds ?? []);
  const [taskIds, setTaskIds] = useState(entry?.taskIds ?? []);
  const [showLinks, setShowLinks] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);

  async function save() {
    setBlocked(false);
    try {
      const next = readPortfolioEntry({ title, kind, status, weeklyMinutes: whole(minutes), maintenance, projectIds, taskIds }, entry?.id ?? uid("portfolio"));
      const issue = portfolioCapacityIssue(state.portfolio, next);
      if (issue) {
        setBlocked(true);
        setError(issue);
        return;
      }
      if (await dispatch({ type: "save-portfolio-entry", entry: next })) onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the portfolio entry.");
    }
  }

  return (
    <FormModal open title="Business portfolio" heading={removing ? "Remove portfolio entry?" : entry ? "Edit venture or product" : "Add venture or product"} onClose={onClose}>
      {removing && entry ? (
        <>
          <Text style={styles.detail}>Remove {entry.title} from the portfolio. Its projects and tasks will remain in Plan.</Text>
          <SheetActions confirmLabel="Remove entry" onCancel={() => setRemoving(false)} onConfirm={async () => {
            if (await dispatch({ type: "delete-portfolio-entry", id: entry.id })) onClose();
          }} />
        </>
      ) : (
        <>
          <Text style={fieldStyles.label}>Name</Text>
          <TextInput accessibilityLabel="Name" value={title} onChangeText={setTitle} maxLength={160} style={fieldStyles.input} />
          <Text style={fieldStyles.label}>Type</Text>
          <FilterChoices label="Portfolio type" choices={portfolioKinds} value={kind} onChange={setKind} />
          <Text style={fieldStyles.label}>Status</Text>
          <FilterChoices label="Portfolio status" choices={portfolioStatuses} value={status} onChange={setStatus} />
          <NumberField label="Weekly allocation (minutes)" value={minutes} onChange={setMinutes} />
          <Text style={fieldStyles.label}>Maintenance responsibilities</Text>
          <TextInput accessibilityLabel="Maintenance responsibilities" value={maintenance} onChangeText={setMaintenance}
            maxLength={1200} multiline style={[fieldStyles.input, fieldStyles.multiline]} />
          <Pressable style={styles.linkButton} accessibilityRole="button" accessibilityState={{ expanded: showLinks }}
            onPress={() => setShowLinks(!showLinks)}>
            <Text style={styles.link}>Link projects and tasks ({projectIds.length + taskIds.length})</Text>
          </Pressable>
          {showLinks ? (
            <View style={styles.group}>
              <SectionLabel>Projects</SectionLabel>
              {state.projects.length ? <LinkChoices items={state.projects.map(({ id, name }) => ({ id, label: name }))}
                selected={projectIds} onChange={setProjectIds} prefix="Project" /> : <Text style={styles.detail}>No projects in Plan yet.</Text>}
              <SectionLabel>Tasks</SectionLabel>
              <Text style={styles.detail}>Tasks from linked projects appear automatically. You can also link individual tasks.</Text>
              {state.tasks.length ? <LinkChoices items={state.tasks.map(({ id, title }) => ({ id, label: title }))}
                selected={taskIds} onChange={setTaskIds} prefix="Task" /> : <Text style={styles.detail}>No tasks in Plan yet.</Text>}
            </View>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={styles.warning}>{error}</Text> : null}
          {blocked ? <ActionChip label="Save as an idea instead" onPress={() => onQuarantine({ title, description: maintenance })} /> : null}
          <SheetActions confirmLabel="Save entry" onCancel={onClose} onConfirm={save} />
          {entry ? (
            <Pressable style={styles.linkButton} accessibilityRole="button" onPress={() => { setError(""); setRemoving(true); }}>
              <Text style={styles.detail}>Remove entry</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </FormModal>
  );
}

function LimitEditor({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [minutes, setMinutes] = useState(state.portfolio.limits.weeklyMinutes?.toString() ?? "");
  const [commitments, setCommitments] = useState(state.portfolio.limits.commitments?.toString() ?? "");
  const [error, setError] = useState("");

  async function save() {
    try {
      const limits = readPortfolioLimits({ weeklyMinutes: minutes.trim() ? whole(minutes) : null,
        commitments: commitments.trim() ? whole(commitments) : null });
      if (await dispatch({ type: "set-portfolio-limits", limits })) onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the portfolio limits.");
    }
  }

  return (
    <FormModal open title="Business portfolio" heading="Set capacity limits" onClose={onClose}>
      <Text style={styles.detail}>Leave a limit blank to turn it off. Enter minutes per week, for example 360 for six hours.</Text>
      <NumberField label="Weekly time limit (minutes)" value={minutes} onChange={setMinutes} />
      <NumberField label="Concurrent commitment limit" value={commitments} onChange={setCommitments} />
      {error ? <Text accessibilityRole="alert" style={styles.warning}>{error}</Text> : null}
      <SheetActions confirmLabel="Save limits" onCancel={onClose} onConfirm={save} />
    </FormModal>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} inputMode="numeric" maxLength={16} style={fieldStyles.input} />
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, marginTop: 12 },
  card: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  wrap: { flexWrap: "wrap" },
  identity: { flex: 1, gap: 3 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  warning: { color: "#F2A6A2", fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 10, gap: 6 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  linkButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13, flexShrink: 1 },
});
