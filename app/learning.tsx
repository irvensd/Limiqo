import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import CommandPage from "@/components/CommandPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import PrimaryButton from "@/components/PrimaryButton";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { readStudyPlan, readStudySession, studyKinds, studyStatuses, type StudyPlan, type StudySession } from "@/lib/career";
import type { Task } from "@/lib/data";
import { localDateKey, todayIsFull, uid } from "@/lib/helpers";
import type { Action } from "@/lib/planner";
import { formatCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

type Editor = { type: "plan"; plan?: StudyPlan } | { type: "session"; plan: StudyPlan; session?: StudySession };

const kindLabels = new Map(studyKinds.map(({ value, title }) => [value, title]));
const statusLabels = new Map(studyStatuses.map(({ value, title }) => [value, title]));

export default function LearningScreen() {
  const { state, dispatch, now } = useStore();
  const { say } = useUI();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [swap, setSwap] = useState<Task | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const today = localDateKey(now);
  const full = todayIsFull(state.tasks);
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));

  return (
    <>
      <CommandPage title="Learning" kicker="Career" parent="/career">
        <View style={styles.list}>
          <PrimaryButton label="Add study plan" onPress={() => setEditor({ type: "plan" })} />
          {!state.career.studyPlans.length ? <Text style={styles.detail}>Pick a skill, course, or lab to work on and log the time you spend on it.</Text> : null}
          {state.career.studyPlans.map((plan) => {
            const minutes = plan.sessions.reduce((total, session) => total + session.minutes, 0);
            const sessions = [...plan.sessions].sort((a, b) => b.date.localeCompare(a.date));
            const task = plan.studyTaskId ? tasks.get(plan.studyTaskId) : undefined;
            const progress = plan.targetMinutes === null ? null : Math.min(100, Math.floor(minutes / plan.targetMinutes * 100));
            return (
              <View key={plan.id} style={styles.card}>
                <Pressable style={styles.row} accessibilityRole="button" accessibilityLabel={"Edit study plan " + plan.title}
                  onPress={() => setEditor({ type: "plan", plan })}>
                  <View style={styles.identity}>
                    <Text style={styles.heading}>{plan.title}</Text>
                    <Text style={styles.detail}>{kindLabels.get(plan.kind)} · {statusLabels.get(plan.status)}</Text>
                  </View>
                  <PencilSimple size={17} color={colors.mutedForeground} />
                </Pressable>
                {plan.goal ? <Text style={styles.detail}>{plan.goal}</Text> : null}
                <Text style={styles.value}>{plan.targetMinutes === null
                  ? minutes + " min logged"
                  : minutes + " of " + plan.targetMinutes + " min logged"} · {sessions.length} {sessions.length === 1 ? "session" : "sessions"}</Text>
                {progress !== null ? (
                  <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Study time progress"
                    aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                    <View style={[styles.bar, { width: `${progress}%` }]} />
                  </View>
                ) : null}
                {plan.status !== "completed" && plan.nextStudyAction ? (
                  <View style={styles.group}>
                    <Text style={styles.detail}>{task?.done ? "Study action completed" : "Next study action"}</Text>
                    <Text style={styles.value}>{task?.title ?? plan.nextStudyAction}</Text>
                    <View style={styles.actions}>
                      {!task ? <ActionChip label="Create study task" onPress={async () => {
                        if (await dispatch({ type: "create-study-task", id: plan.id })) say("Study task saved to Up next.");
                      }} /> : null}
                      {task && !task.done && !task.today ? (
                        <ActionChip label={full ? "Swap onto Today" : "Add to Today"} tone="primary" onPress={() => {
                          if (full) setSwap(task);
                          else void dispatch({ type: "bring-task-to-today", id: task.id });
                        }} />
                      ) : null}
                      {task?.today && !task.done ? (
                        <Link href="/(tabs)/today" asChild>
                          <Pressable style={styles.linkButton}><Text style={styles.link}>View on Today</Text></Pressable>
                        </Link>
                      ) : null}
                    </View>
                  </View>
                ) : null}
                <View style={styles.group}>
                  <View style={[styles.row, styles.wrap]}>
                    <SectionLabel>Session log</SectionLabel>
                    <ActionChip label="Log session" onPress={() => setEditor({ type: "session", plan })} />
                  </View>
                  {!sessions.length ? <Text style={styles.detail}>No sessions logged yet.</Text> : null}
                  {sessions.map((session) => (
                    <Pressable key={session.id} style={styles.row} accessibilityRole="button"
                      accessibilityLabel={`Edit study session on ${session.date} for ${plan.title}`}
                      onPress={() => setEditor({ type: "session", plan, session })}>
                      <View style={styles.identity}>
                        <Text style={styles.value}>{formatCalendarDay(session.date, { month: "short", day: "numeric", year: "numeric" })} · {session.minutes} min</Text>
                        {session.notes ? <Text style={styles.detail}>{session.notes}</Text> : null}
                      </View>
                      <PencilSimple size={15} color={colors.mutedForeground} />
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      </CommandPage>
      {editor ? <LearningEditor editor={editor} today={today} dispatch={dispatch} onClose={() => setEditor(null)} /> : null}
      {swap ? <SwapTodaySheet open incomingTitle={swap.title} onClose={() => setSwap(null)}
        onChoose={async (outId) => {
          if (await dispatch({ type: "swap-today-task", outId, inId: swap.id })) setSwap(null);
        }} /> : null}
    </>
  );
}

function LearningEditor({ editor, today, dispatch, onClose }: {
  editor: Editor;
  today: string;
  dispatch: (action: Action) => Promise<boolean>;
  onClose: () => void;
}) {
  const plan = editor.plan;
  const session = editor.type === "session" ? editor.session : undefined;
  const [title, setTitle] = useState(plan?.title ?? "");
  const [kind, setKind] = useState<StudyPlan["kind"]>(plan?.kind ?? "skill");
  const [status, setStatus] = useState<StudyPlan["status"]>(plan?.status ?? "planned");
  const [goal, setGoal] = useState(plan?.goal ?? "");
  const [target, setTarget] = useState(plan?.targetMinutes?.toString() ?? "");
  const [action, setAction] = useState(plan?.nextStudyAction ?? "");
  const [date, setDate] = useState(session?.date ?? today);
  const [minutes, setMinutes] = useState(session?.minutes.toString() ?? "");
  const [notes, setNotes] = useState(session?.notes ?? "");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const editing = editor.type === "plan" ? Boolean(plan) : Boolean(session);
  const label = editor.type === "plan" ? "study plan" : "session";

  async function persist(change: Action) {
    if (await dispatch(change)) onClose();
    else setError("Couldn’t save this change. Try again.");
  }

  async function save() {
    try {
      if (editor.type === "plan") {
        const targetMinutes = !target.trim() ? null : /^\d+$/.test(target.trim()) ? Number(target) : NaN;
        const item = readStudyPlan({ title, kind, status, goal, targetMinutes, nextStudyAction: action, sessions: [] }, plan?.id ?? uid("study-plan"));
        await persist({ type: "save-study-plan", plan: item });
      } else {
        const item = readStudySession({ date: date.trim(), minutes: /^\d+$/.test(minutes.trim()) ? Number(minutes) : NaN, notes }, session?.id ?? uid("session"));
        if (item.date > today) throw new Error("Use today’s date or an earlier date.");
        await persist({ type: "save-study-session", id: editor.plan.id, session: item });
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save this change.");
    }
  }

  return (
    <FormModal open title="Learning" heading={removing ? "Remove " + label + "?" : (editing ? "Edit " : editor.type === "plan" ? "Add " : "Log ") + label} onClose={onClose}>
      {removing && plan ? (
        <>
          <Text style={styles.detail}>{session ? "Remove this entry from the session log." : "Remove this study plan and its session log."}</Text>
          <SheetActions confirmLabel={"Remove " + label} onCancel={() => { setRemoving(false); setError(""); }}
            onConfirm={() => persist(session
              ? { type: "delete-study-session", id: plan.id, sessionId: session.id }
              : { type: "delete-study-plan", id: plan.id })} />
        </>
      ) : (
        <>
          {editor.type === "plan" ? (
            <>
              <Field label="Study plan name" value={title} onChange={setTitle} placeholder="e.g. Learn SQL joins" />
              <Text style={fieldStyles.label}>Type</Text>
              <FilterChoices label="Study plan type" choices={studyKinds} value={kind} onChange={setKind} />
              <Text style={fieldStyles.label}>Status</Text>
              <FilterChoices label="Study plan status" choices={studyStatuses} value={status} onChange={setStatus} />
              <Field label="Learning goal" value={goal} onChange={setGoal} />
              <Field label="Target minutes (optional)" value={target} onChange={setTarget} inputMode="numeric" maxLength={16} />
              <Field label="Next study action" value={action} onChange={setAction} />
            </>
          ) : (
            <>
              <Field label="Session date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" maxLength={10} />
              <Field label="Minutes studied" value={minutes} onChange={setMinutes} inputMode="numeric" maxLength={4} />
              <Field label="Session notes" value={notes} onChange={setNotes} />
            </>
          )}
          <SheetActions confirmLabel={"Save " + label} onCancel={onClose} onConfirm={save} />
          {editing ? (
            <Pressable style={styles.linkButton} accessibilityRole="button" onPress={() => { setError(""); setRemoving(true); }}>
              <Text style={styles.detail}>Remove {label}</Text>
            </Pressable>
          ) : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
    </FormModal>
  );
}

function Field({ label, value, onChange, placeholder, maxLength = 160, inputMode = "text" }: {
  label: string; value: string; onChange: (value: string) => void; placeholder?: string; maxLength?: number; inputMode?: "text" | "numeric";
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={maxLength}
        placeholder={placeholder} placeholderTextColor={colors.mutedForeground} inputMode={inputMode} style={fieldStyles.input} />
    </>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 12, gap: 14 },
  card: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  wrap: { flexWrap: "wrap" },
  identity: { flex: 1, gap: 3 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  track: { height: 7, borderRadius: 4, overflow: "hidden", backgroundColor: colors.secondary },
  bar: { height: "100%", backgroundColor: colors.primary },
  group: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 10, gap: 6 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  linkButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
