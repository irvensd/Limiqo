import { useState } from "react";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import SwapTodaySheet from "@/components/SwapTodaySheet";
import { SectionLabel } from "@/components/Type";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import {
  languagePracticeKinds, readStudyPlan, readStudySession, studyKinds, studyStatuses,
  type LanguagePractice, type StudyPlan, type StudySession,
} from "@/lib/career";
import type { Task } from "@/lib/data";
import { localDateKey, todayIsFull, uid } from "@/lib/helpers";
import type { Action } from "@/lib/planner";
import { formatCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

type Editor =
  | { type: "plan"; kind?: StudyPlan["kind"]; plan?: StudyPlan; list?: string }
  | { type: "session"; plan: StudyPlan; session?: StudySession };

const sections = [
  { value: "study", title: "Study plans" }, { value: "reading", title: "Reading lists" }, { value: "language", title: "Language goals" },
] as const;
const emptyMessages = {
  study: "Pick a skill, course, or lab to work on and log the time you spend on it.",
  reading: "Give a reading list a name, then add books or articles to it and track what you finish.",
  language: "Set a goal for a language you’re learning and log your practice as you go.",
};
const readingStatuses = [
  { value: "planned", title: "To read" }, { value: "in-progress", title: "Reading" }, { value: "completed", title: "Finished" },
] as const;
const practiceChoices = [{ value: "", title: "General" }, ...languagePracticeKinds] as const;
const kindLabels = new Map<StudyPlan["kind"], string>(studyKinds.map(({ value, title }) => [value, title]));
const practiceLabels = new Map(languagePracticeKinds.map(({ value, title }) => [value, title]));

function planLabel(kind: StudyPlan["kind"]) {
  if (kind === "reading") return "reading item";
  if (kind === "language") return "language goal";
  return "study plan";
}

export default function LearningScreen() {
  const { state, dispatch, now } = useStore();
  const { say } = useUI();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [view, setView] = useState<(typeof sections)[number]["value"]>("study");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [swap, setSwap] = useState<Task | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const today = localDateKey(now);
  const full = todayIsFull(state.tasks);
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));

  const plans = state.career.studyPlans.filter((plan) =>
    view === "study" ? plan.kind !== "reading" && plan.kind !== "language" : plan.kind === view);
  const readingLists = new Map<string, { name: string; items: StudyPlan[] }>();
  for (const plan of plans) {
    if (!plan.reading) continue;
    const name = plan.reading.list;
    const key = name.toLowerCase();
    const group = readingLists.get(key) ?? { name, items: [] };
    group.items.push(plan);
    readingLists.set(key, group);
  }
  const newKind = view === "study" ? "skill" : view;
  const nextStudy = plans.find((plan) => plan.status !== "completed" && plan.nextStudyAction
    && (!plan.studyTaskId || !tasks.get(plan.studyTaskId)?.done));

  function renderPlan(plan: StudyPlan) {
    const minutes = plan.sessions.reduce((total, session) => total + session.minutes, 0);
    const sessions = [...plan.sessions].sort((a, b) => b.date.localeCompare(a.date));
    const task = plan.studyTaskId ? tasks.get(plan.studyTaskId) : undefined;
    const progress = plan.targetMinutes === null ? null : minutes / plan.targetMinutes * 100;
    const reading = plan.reading;
    const status = (reading ? readingStatuses : studyStatuses).find(({ value }) => value === plan.status)?.title;
    const subtitle = [reading ? reading.author : plan.language ?? kindLabels.get(plan.kind), status].filter(Boolean).join(" · ");
    const practiceTotals = new Map<LanguagePractice, number>();
    if (plan.kind === "language") {
      for (const { practice, minutes } of sessions) {
        if (practice) practiceTotals.set(practice, (practiceTotals.get(practice) ?? 0) + minutes);
      }
    }

    return (
      <View key={plan.id} style={styles.card}>
        <Pressable style={styles.row} accessibilityRole="button" accessibilityLabel={`Edit ${planLabel(plan.kind)} ${plan.title}`}
          onPress={() => setEditor({ type: "plan", plan })}>
          <View style={styles.identity}>
            <Text style={styles.heading}>{plan.title}</Text>
            <Text style={styles.detail}>{subtitle}</Text>
          </View>
          <PencilSimple size={17} color={colors.mutedForeground} />
        </Pressable>
        {plan.goal ? <Text style={styles.detail}>{plan.goal}</Text> : null}
        {reading ? (
          <View style={styles.identity}>
            <Text style={styles.value}>{reading.totalPages
              ? `${reading.pagesRead} of ${reading.totalPages} pages read`
              : `${reading.pagesRead} ${reading.pagesRead === 1 ? "page" : "pages"} read`}</Text>
            {reading.totalPages ? <LearningProgress label="Pages read progress" value={reading.pagesRead / reading.totalPages * 100} /> : null}
          </View>
        ) : null}
        <Text style={styles.value}>{plan.targetMinutes === null
          ? minutes + " min logged"
          : minutes + " of " + plan.targetMinutes + " min logged"} · {sessions.length} {sessions.length === 1 ? "session" : "sessions"}</Text>
        {progress !== null ? <LearningProgress label={plan.kind === "language" ? "Practice time progress" : "Study time progress"} value={progress} /> : null}
        {practiceTotals.size ? (
          <Text style={styles.detail}>{languagePracticeKinds.flatMap(({ value, title }) =>
            practiceTotals.has(value) ? [`${title} ${practiceTotals.get(value)} min`] : []).join(" · ")}</Text>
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
                <Text style={styles.value}>
                  {formatCalendarDay(session.date, { month: "short", day: "numeric", year: "numeric" })} · {session.minutes} min
                  {session.practice ? " · " + practiceLabels.get(session.practice) : ""}
                </Text>
                {session.notes ? <Text style={styles.detail}>{session.notes}</Text> : null}
              </View>
              <PencilSimple size={15} color={colors.mutedForeground} />
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <>
      <LifeToolPage title="Learning" kicker={from === "career" ? "Career" : "Life"}
        parent={from === "career" ? "/career" : "/(tabs)/life"}
        action={{ label: "Add " + planLabel(newKind), onPress: () => setEditor({ type: "plan", kind: newKind }) }}
        attention={{ title: "Next study action", detail: nextStudy
          ? nextStudy.title + " · " + (nextStudy.studyTaskId ? tasks.get(nextStudy.studyTaskId)?.title ?? nextStudy.nextStudyAction : nextStudy.nextStudyAction)
          : "No next action set for this view." }}>
        <View style={styles.list}>
          <FilterChoices label="Learning sections" choices={sections} value={view} onChange={setView} />
          {!plans.length ? <Text style={styles.detail}>{emptyMessages[view]}</Text> : null}
          {view === "reading" ? [...readingLists.values()].map(({ name, items }) => (
            <View key={name} style={styles.list}>
              <View style={styles.row}>
                <View style={styles.identity}>
                  <SectionLabel>{name}</SectionLabel>
                  <Text style={styles.detail}>{items.filter(({ status }) => status === "completed").length} of {items.length} finished</Text>
                </View>
                <ActionChip label="Add item" accessibilityLabel={"Add item to " + name}
                  onPress={() => setEditor({ type: "plan", kind: "reading", list: name })} />
              </View>
              {items.map(renderPlan)}
            </View>
          )) : plans.map(renderPlan)}
        </View>
      </LifeToolPage>
      {editor ? <LearningEditor editor={editor} today={today} dispatch={dispatch} onClose={() => setEditor(null)} /> : null}
      {swap ? <SwapTodaySheet open incomingTitle={swap.title} onClose={() => setSwap(null)}
        onChoose={async (outId) => {
          if (await dispatch({ type: "swap-today-task", outId, inId: swap.id })) setSwap(null);
        }} /> : null}
    </>
  );
}

function LearningProgress({ label, value }: { label: string; value: number }) {
  const percent = Math.min(100, Math.floor(value));
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <View style={[styles.bar, { width: `${percent}%` }]} />
    </View>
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
  const [kind, setKind] = useState<StudyPlan["kind"]>(plan?.kind ?? (editor.type === "plan" ? editor.kind : undefined) ?? "skill");
  const reading = kind === "reading";
  const languageGoal = kind === "language";
  const [list, setList] = useState(plan?.reading?.list ?? (editor.type === "plan" ? editor.list : undefined) ?? "Reading list");
  const [author, setAuthor] = useState(plan?.reading?.author ?? "");
  const [pagesRead, setPagesRead] = useState(plan?.reading?.pagesRead.toString() ?? "");
  const [totalPages, setTotalPages] = useState(plan?.reading?.totalPages?.toString() ?? "");
  const [language, setLanguage] = useState(plan?.language ?? "");
  const [status, setStatus] = useState<StudyPlan["status"]>(plan?.status ?? "planned");
  const [goal, setGoal] = useState(plan?.goal ?? "");
  const [target, setTarget] = useState(plan?.targetMinutes?.toString() ?? "");
  const [action, setAction] = useState(plan?.nextStudyAction ?? "");
  const [date, setDate] = useState(session?.date ?? today);
  const [minutes, setMinutes] = useState(session?.minutes.toString() ?? "");
  const [notes, setNotes] = useState(session?.notes ?? "");
  const [practice, setPractice] = useState<LanguagePractice | "">(session?.practice ?? "");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const editing = editor.type === "plan" ? Boolean(plan) : Boolean(session);
  const label = editor.type === "plan" ? planLabel(kind) : "session";

  async function persist(change: Action) {
    if (await dispatch(change)) onClose();
    else setError("Couldn’t save this change. Try again.");
  }

  async function save() {
    try {
      if (editor.type === "plan") {
        const targetMinutes = target.trim() ? wholeNumber(target) : null;
        const item = readStudyPlan({
          title, kind, status, goal, targetMinutes, language, nextStudyAction: action, sessions: [],
          reading: {
            list, author,
            pagesRead: pagesRead.trim() ? wholeNumber(pagesRead) : 0,
            totalPages: totalPages.trim() ? wholeNumber(totalPages) : null,
          },
        }, plan?.id ?? uid("study-plan"));
        await persist({ type: "save-study-plan", plan: item });
      } else {
        const item = readStudySession({
          date: date.trim(), minutes: wholeNumber(minutes), notes, practice: practice || undefined,
        }, session?.id ?? uid("session"));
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
          <Text style={styles.detail}>{session ? "Remove this entry from the session log." : `Remove this ${label} and its session log.`}</Text>
          <SheetActions confirmLabel={"Remove " + label} onCancel={() => { setRemoving(false); setError(""); }}
            onConfirm={() => persist(session
              ? { type: "delete-study-session", id: plan.id, sessionId: session.id }
              : { type: "delete-study-plan", id: plan.id })} />
        </>
      ) : (
        <>
          {editor.type === "plan" ? (
            <>
              {languageGoal ? <Field label="Language" value={language} onChange={setLanguage} placeholder="e.g. Spanish" /> : null}
              <Field label={reading ? "Title" : languageGoal ? "Language goal" : "Study plan name"}
                value={title} onChange={setTitle}
                placeholder={reading ? "Book or article title" : languageGoal ? "e.g. Hold a 10-minute conversation" : "e.g. Learn SQL joins"} />
              {reading ? (
                <>
                  <Field label="Reading list name" value={list} onChange={setList} />
                  <Field label="Author (optional)" value={author} onChange={setAuthor} />
                  <Field label="Pages read" value={pagesRead} onChange={setPagesRead} placeholder="0" inputMode="numeric" maxLength={16} />
                  <Field label="Total pages (optional)" value={totalPages} onChange={setTotalPages} inputMode="numeric" maxLength={16} />
                </>
              ) : null}
              {!reading && !languageGoal ? (
                <>
                  <Text style={fieldStyles.label}>Type</Text>
                  <FilterChoices label="Study plan type" choices={studyKinds} value={kind} onChange={setKind} />
                </>
              ) : null}
              <Text style={fieldStyles.label}>Status</Text>
              <FilterChoices label="Study plan status" choices={reading ? readingStatuses : studyStatuses} value={status} onChange={setStatus} />
              <Field label={reading || languageGoal ? "Details (optional)" : "Learning goal"} value={goal} onChange={setGoal} />
              <Field label="Target minutes (optional)" value={target} onChange={setTarget} inputMode="numeric" maxLength={16} />
              <Field label="Next study action" value={action} onChange={setAction} />
            </>
          ) : (
            <>
              <Field label="Session date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" maxLength={10} />
              <Field label={reading ? "Minutes read" : languageGoal ? "Minutes practiced" : "Minutes studied"}
                value={minutes} onChange={setMinutes} inputMode="numeric" maxLength={4} />
              {languageGoal ? (
                <>
                  <Text style={fieldStyles.label}>Practice type</Text>
                  <FilterChoices label="Practice type" choices={practiceChoices} value={practice} onChange={setPractice} />
                </>
              ) : null}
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

function wholeNumber(value: string) {
  const digits = value.trim();
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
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
