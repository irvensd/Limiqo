import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { ArrowUpRight, PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import MilestoneLink from "@/components/MilestoneLink";
import LifeToolPage from "@/components/LifeToolPage";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { certificationStatuses, nextCareerEvent, readCareer, type CareerObjective, type Certification, type CertificationStatus } from "@/lib/career";
import { formatMoney, parseCents } from "@/lib/finance/ledger";
import { localDateKey, uid } from "@/lib/helpers";
import type { Action } from "@/lib/planner";
import { formatCalendarDay, formatScheduleTime } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

type Editor = { type: "objective"; entry?: CareerObjective } | { type: "certification"; entry?: Certification };
const statusNames = new Map(certificationStatuses.map(({ value, title }) => [value, title]));

export default function CareerScreen() {
  const { state, now, dispatch } = useStore();
  const { say } = useUI();
  const [editor, setEditor] = useState<Editor | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const { objectives, certifications } = state.career;
  const today = localDateKey(now);
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const nextExam = certifications.filter((item) => item.status !== "earned" && item.examDate && item.examDate >= today)
    .sort((a, b) => (a.examDate ?? "").localeCompare(b.examDate ?? ""))[0];
  const nextEvent = nextCareerEvent(state.career.jobApplications, tasks, now);
  const dateLabel = (date: string) => formatCalendarDay(date, { month: "short", day: "numeric", year: "numeric" });

  return (
    <>
      <LifeToolPage title="Career" action={{ label: "Add objective", onPress: () => setEditor({ type: "objective" }) }}
        attention={nextEvent ? {
          title: nextEvent.overdue ? "Overdue follow-up" : nextEvent.kind === "interview" ? "Next interview" : "Next follow-up",
          detail: nextEvent.application.role + " · " + nextEvent.application.company + " · "
            + dateLabel(nextEvent.scheduledFor.slice(0, 10)) + " at " + formatScheduleTime(nextEvent.scheduledFor),
          link: { label: "View career event in Calendar", href: { pathname: "/(tabs)/plan/calendar",
            params: { day: nextEvent.scheduledFor.slice(0, 10), area: nextEvent.area } } },
        } : nextExam?.examDate ? {
          title: "Next exam · " + dateLabel(nextExam.examDate), detail: nextExam.name,
        } : {
          title: "Upcoming career dates",
          detail: "No interviews, follow-ups, or exams scheduled.",
        }}>
        <View style={styles.section}>
          <Link href="/job-applications" asChild>
            <Pressable style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.heading}>Job applications</Text>
                <ArrowUpRight size={17} color={colors.primary} />
              </View>
              <Text style={styles.detail}>Track stages, interviews, and follow-ups</Text>
            </Pressable>
          </Link>
          <Link href={{ pathname: "/learning", params: { from: "career" } }} asChild>
            <Pressable style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.heading}>Learning</Text>
                <ArrowUpRight size={17} color={colors.primary} />
              </View>
              <Text style={styles.detail}>Study plans, session logs, and progress</Text>
            </Pressable>
          </Link>
          <MilestoneLink scope={{ kind: "career" }} owner="Career portfolio" />
        </View>
        <View style={styles.section}>
          <SectionLabel>Career objectives</SectionLabel>
          {!objectives.length ? <Text style={styles.detail}>Start with a career objective, then add a target role or annual salary goal.</Text> : null}
          {objectives.map((objective) => (
            <View key={objective.id} style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityLabel={"Edit objective " + objective.title}
                style={styles.cardHead} onPress={() => setEditor({ type: "objective", entry: objective })}>
                <Text style={styles.heading}>{objective.title}</Text>
                <PencilSimple size={17} color={colors.mutedForeground} />
              </Pressable>
              {objective.targetRole ? <Text style={styles.detail}>Target role · {objective.targetRole}</Text> : null}
              {objective.salaryCents !== null ? <Text style={styles.value}>{formatMoney(objective.salaryCents)} USD / year</Text> : null}
              <MilestoneLink scope={{ kind: "objective", id: objective.id }} owner={objective.title} />
            </View>
          ))}
        </View>
        <View style={styles.section}>
          <View style={styles.row}>
            <SectionLabel>Certifications</SectionLabel>
            <ActionChip label="Add certification" onPress={() => setEditor({ type: "certification" })} />
          </View>
          {!certifications.length ? <Text style={styles.detail}>Track a certification from your first study session through exam day.</Text> : null}
          {certifications.map((certification) => {
            const task = certification.studyTaskId ? tasks.get(certification.studyTaskId) : undefined;
            return (
              <View key={certification.id} style={styles.card}>
                <Pressable accessibilityRole="button" accessibilityLabel={"Edit certification " + certification.name}
                  style={styles.cardHead} onPress={() => setEditor({ type: "certification", entry: certification })}>
                  <Text style={styles.heading}>{certification.name}</Text>
                  <PencilSimple size={17} color={colors.mutedForeground} />
                </Pressable>
                <View style={styles.row}>
                  <Text style={styles.status}>{statusNames.get(certification.status)}</Text>
                  {certification.examDate ? (
                    <Text style={styles.detail}>
                      {certification.status !== "earned" && certification.examDate < today ? "Exam date passed" : "Exam"} · {dateLabel(certification.examDate)}
                    </Text>
                  ) : null}
                </View>
                <MilestoneLink scope={{ kind: "certification", id: certification.id }} owner={certification.name} />
                {certification.status !== "earned" && certification.nextStudyAction ? (
                  <View style={styles.study}>
                    <Text style={styles.detail}>{task?.done ? "Study action completed" : "Next study action"}</Text>
                    <Text style={styles.value}>{task?.title ?? certification.nextStudyAction}</Text>
                    {task ? (
                      <Link href={{ pathname: "/(tabs)/plan", params: { area: task.area } }} asChild>
                        <Pressable accessibilityLabel={"Open Plan for " + certification.name} style={styles.plan}>
                          <Text style={styles.link}>View in Plan</Text>
                          <ArrowUpRight size={15} color={colors.primary} />
                        </Pressable>
                      </Link>
                    ) : (
                      <ActionChip label="Add to Plan" accessibilityLabel={"Add study action for " + certification.name}
                        onPress={async () => {
                          if (await dispatch({ type: "plan-certification-study", id: certification.id })) say("Study action added to Plan.");
                        }} />
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </LifeToolPage>
      {editor ? <CareerEditor editor={editor} onClose={() => setEditor(null)} dispatch={dispatch} /> : null}
    </>
  );
}

function CareerEditor({ editor, onClose, dispatch }: {
  editor: Editor;
  onClose: () => void;
  dispatch: (action: Action) => Promise<boolean>;
}) {
  const objective = editor.type === "objective" ? editor.entry : undefined;
  const certification = editor.type === "certification" ? editor.entry : undefined;
  const [title, setTitle] = useState(objective?.title ?? certification?.name ?? "");
  const [role, setRole] = useState(objective?.targetRole ?? "");
  const [salary, setSalary] = useState(objective?.salaryCents ? formatMoney(objective.salaryCents).replace(/[$,]/g, "") : "");
  const [status, setStatus] = useState<CertificationStatus>(certification?.status ?? "planned");
  const [date, setDate] = useState(certification?.examDate ?? "");
  const [study, setStudy] = useState(certification?.nextStudyAction ?? "");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const entry = editor.entry;

  async function persist(action: Action) {
    if (await dispatch(action)) onClose();
    else setError("Career couldn’t save this change. Try again.");
  }

  async function save() {
    try {
      const id = entry?.id ?? uid(editor.type);
      if (editor.type === "objective") {
        const salaryCents = salary.trim() ? parseCents(salary) : null;
        if (salary.trim() && salaryCents === null) throw new Error("Enter a positive salary goal in USD.");
        const { objectives: [item] } = readCareer({ objectives: [{ id, title, targetRole: role, salaryCents }], certifications: [] });
        await persist({ type: "save-career-objective", objective: item });
      } else {
        const { certifications: [item] } = readCareer({ objectives: [], certifications: [{ id, name: title, status,
          examDate: date.trim() || null, nextStudyAction: study }] });
        await persist({ type: "save-certification", certification: item });
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Career couldn’t save this change.");
    }
  }

  return (
    <FormModal open title="Career" heading={removing ? "Remove " + editor.type + "?" : (entry ? "Edit " : "Add ") + editor.type} onClose={onClose}>
      {removing && entry ? (
        <>
          <Text style={styles.detail}>{objective?.title ?? certification?.name} will be removed from Career.</Text>
          <SheetActions confirmLabel={"Remove " + editor.type} onCancel={() => { setRemoving(false); setError(""); }}
            onConfirm={() => persist({ type: editor.type === "objective" ? "delete-career-objective" : "delete-certification", id: entry.id })} />
        </>
      ) : (
        <>
          <CareerField label={editor.type === "objective" ? "Objective" : "Certification name"} value={title} onChange={setTitle}
            placeholder={editor.type === "objective" ? "e.g. Move into cloud security" : "e.g. CompTIA Security+"} />
          {editor.type === "objective" ? (
            <>
              <CareerField label="Target role" value={role} onChange={setRole} placeholder="e.g. Security engineer" />
              <CareerField label="Annual salary goal (USD)" value={salary} onChange={setSalary} inputMode="decimal" maxLength={17} />
            </>
          ) : (
            <>
              <Text style={fieldStyles.label}>Status</Text>
              <FilterChoices label="Certification status" choices={certificationStatuses} value={status} onChange={setStatus} />
              <CareerField label="Exam date" value={date} onChange={setDate} maxLength={10} placeholder="YYYY-MM-DD" />
              <CareerField label="Next study action" value={study} onChange={setStudy} placeholder="e.g. Take one timed practice test" />
            </>
          )}
          <SheetActions confirmLabel={"Save " + editor.type} onCancel={onClose} onConfirm={save} />
          {entry ? (
            <Pressable accessibilityRole="button" style={styles.plan} onPress={() => { setError(""); setRemoving(true); }}>
              <Text style={styles.detail}>Remove {editor.type}</Text>
            </Pressable>
          ) : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
    </FormModal>
  );
}

function CareerField({ label, value, onChange, placeholder, maxLength = 160, inputMode = "text" }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  inputMode?: "text" | "decimal";
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={fieldStyles.input} value={value} onChangeText={onChange}
        maxLength={maxLength} inputMode={inputMode} placeholder={placeholder} placeholderTextColor={colors.mutedForeground} />
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 24, gap: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  card: { gap: 10, padding: 16, borderRadius: 14, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 32 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  status: { color: colors.accent, fontFamily: fonts.medium, fontSize: 13, backgroundColor: colors.secondary, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  study: { alignItems: "flex-start", borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  plan: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
