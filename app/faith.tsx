import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import ProgressBar from "@/components/ProgressBar";
import QuickCaptureSheet from "@/components/QuickCaptureSheet";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { SectionLabel } from "@/components/Type";
import { CommitmentEditor, FaithEditor, type FaithEdit } from "@/components/faith/FaithEditors";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { faithStudyKinds } from "@/lib/faith";
import { localDateKey } from "@/lib/helpers";
import { formatCalendarDay, formatScheduleTime } from "@/lib/schedule";
import { useStore } from "@/lib/store";

const views = [
  { value: "reading", title: "Reading" }, { value: "prayer", title: "Prayer" },
  { value: "study", title: "Study & practice" }, { value: "commitments", title: "Commitments" },
] as const;

const dayLabel = (date: string) => formatCalendarDay(date, { month: "short", day: "numeric", year: "numeric" });

export default function FaithScreen() {
  const { state, dispatch, now } = useStore();
  const [view, setView] = useState<(typeof views)[number]["value"]>("reading");
  const [editor, setEditor] = useState<FaithEdit | null>(null);
  const [adding, setAdding] = useState(false);
  const [scheduling, setScheduling] = useState<Task | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const { readingPlans, prayers, studies, commitments } = state.faith;
  const today = localDateKey(now);
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const ministry = state.areas.find((area) => area.toLowerCase() === "ministry");
  const commitmentTasks = commitments.map(({ taskId }) => tasks.get(taskId)).filter((task): task is Task => Boolean(task));

  const nextReading = readingPlans.find((plan) => plan.passages.some((passage) => !passage.done));
  const nextPassage = nextReading?.passages.find((passage) => !passage.done);
  const nextCommitment = commitmentTasks.filter((task) => !task.done)
    .sort((a, b) => (a.scheduledFor ?? a.dueDate ?? "9999").localeCompare(b.scheduledFor ?? b.dueDate ?? "9999"))[0];
  const commitmentDay = nextCommitment?.scheduledFor?.slice(0, 10) ?? nextCommitment?.dueDate;
  const unanswered = prayers.filter((prayer) => !prayer.answered).length;
  const latestStudy = studies.reduce<(typeof studies)[number] | undefined>((latest, entry) =>
    !latest || entry.date >= latest.date ? entry : latest, undefined);
  const actions = {
    reading: { label: "Add reading plan", onPress: () => setEditor({ type: "reading" }) },
    prayer: { label: "Add prayer", onPress: () => setEditor({ type: "prayer" }) },
    study: { label: "Add study entry", onPress: () => setEditor({ type: "study" }) },
    commitments: { label: "Add commitment", onPress: () => setAdding(true) },
  };

  return (
    <>
      <LifeToolPage title="Faith" action={actions[view]}
        attention={view === "prayer" ? {
          title: "Prayer list",
          detail: unanswered ? `${unanswered} open prayer ${unanswered === 1 ? "request" : "requests"}.` : "No open prayer requests.",
        } : view === "commitments" ? {
          title: nextCommitment ? "Next ministry commitment" : "Ministry commitments",
          detail: nextCommitment ? [nextCommitment.title, commitmentDay && dayLabel(commitmentDay)].filter(Boolean).join(" · ")
            : "Add a commitment to see what’s next.",
        } : view === "study" ? {
          title: "Latest study entry",
          detail: latestStudy ? latestStudy.title + " · " + dayLabel(latestStudy.date) : "No study entries logged.",
        } : {
          title: "Next reading",
          detail: nextReading && nextPassage ? nextReading.title + " · " + nextPassage.reference : "No unread passages in your plans.",
        }}>
        <View style={styles.list}>
          <FilterChoices label="Faith sections" choices={views} value={view} onChange={setView} />
          {view === "reading" ? (
            <>
              {!readingPlans.length ? <Text style={styles.detail}>Add passages to a Bible reading plan and check them off as you read.</Text> : null}
              {readingPlans.map((plan) => {
                const count = plan.passages.filter(({ done }) => done).length;
                return (
                  <View key={plan.id} style={styles.card}>
                    <EditHeading title={plan.title} label={"Edit reading plan " + plan.title} onPress={() => setEditor({ type: "reading", plan })} />
                    <Text style={styles.detail}>{count} of {plan.passages.length} passages read</Text>
                    <ProgressBar value={count / plan.passages.length * 100} />
                    {plan.passages.map((passage) => (
                      <Pressable key={passage.id} accessibilityRole="checkbox" accessibilityLabel={passage.reference} aria-checked={passage.done}
                        style={styles.linkButton} onPress={() => void dispatch({ type: "set-reading-progress", id: plan.id, passageId: passage.id, done: !passage.done })}>
                        <Text style={passage.done ? styles.detail : styles.value}>{passage.done ? "✓ " : "○ "}{passage.reference}</Text>
                      </Pressable>
                    ))}
                  </View>
                );
              })}
            </>
          ) : view === "prayer" ? (
            <>
              {!prayers.length ? <Text style={styles.detail}>Keep a list of prayer requests and mark when you prayed for them.</Text> : null}
              {[false, true].map((answered) => {
                const matching = prayers.filter((prayer) => prayer.answered === answered);
                return matching.length ? (
                  <View key={String(answered)} style={styles.list}>
                    <SectionLabel>{answered ? "Answered" : "Prayer list"}</SectionLabel>
                    {matching.map((prayer) => (
                      <View key={prayer.id} style={styles.card}>
                        <EditHeading title={prayer.title} label={"Edit prayer " + prayer.title} onPress={() => setEditor({ type: "prayer", prayer })} />
                        {prayer.notes ? <Text style={styles.value}>{prayer.notes}</Text> : null}
                        {prayer.lastPrayedOn ? <Text style={styles.detail}>{prayer.lastPrayedOn === today ? "Prayed today" : "Last prayed " + dayLabel(prayer.lastPrayedOn)}</Text> : null}
                        <View style={styles.actions}>
                          {!answered && prayer.lastPrayedOn !== today ? <ActionChip label="Mark prayed today"
                            onPress={() => void dispatch({ type: "mark-prayed", id: prayer.id })} /> : null}
                          <ActionChip label={answered ? "Reopen prayer" : "Mark answered"}
                            onPress={() => void dispatch({ type: "set-prayer-answered", id: prayer.id, answered: !answered })} />
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null;
              })}
            </>
          ) : view === "study" ? (
            <>
              {!studies.length ? <Text style={styles.detail}>Log a passage you studied or a question you practiced answering.</Text> : null}
              {faithStudyKinds.map(({ value, title }) => {
                const matching = studies.filter(({ kind }) => kind === value).reverse().sort((a, b) => b.date.localeCompare(a.date));
                return matching.length ? (
                  <View key={value} style={styles.list}>
                    <SectionLabel>{title}</SectionLabel>
                    {matching.map((study) => (
                      <View key={study.id} style={styles.card}>
                        <EditHeading title={study.title} label={"Edit study " + study.title} onPress={() => setEditor({ type: "study", study })} />
                        <Text style={styles.detail}>{dayLabel(study.date)}{study.reference ? " · " + study.reference : ""}</Text>
                        {study.notes ? <Text style={styles.value}>{study.notes}</Text> : null}
                      </View>
                    ))}
                  </View>
                ) : null;
              })}
            </>
          ) : (
            <>
              <View style={styles.actions}>
                <Link href={{ pathname: "/(tabs)/plan", params: { area: ministry } }} asChild>
                  <Pressable style={styles.linkButton}><Text style={styles.link}>Open ministry plan</Text></Pressable>
                </Link>
              </View>
              {!commitmentTasks.length ? <Text style={styles.detail}>Add sermon prep, ministry responsibilities, or preaching dates to Plan and Calendar.</Text> : null}
              {[false, true].map((done) => {
                const matching = commitmentTasks.filter((task) => task.done === done);
                return matching.length ? (
                  <View key={String(done)} style={styles.list}>
                    <SectionLabel>{done ? "Completed" : "Open commitments"}</SectionLabel>
                    {matching.map((task) => (
                      <View key={task.id} style={styles.card}>
                        <EditHeading title={task.title} label={"Edit " + task.title} onPress={() => setEditingTask(task)} />
                        <TaskTimingSummary task={task} />
                        {task.scheduledFor ? <Text style={styles.detail}>{dayLabel(task.scheduledFor.slice(0, 10))} · {formatScheduleTime(task.scheduledFor)}</Text> : null}
                        <View style={styles.actions}>
                          {!done ? <ActionChip label={task.scheduledFor ? "Edit schedule" : "Schedule"} onPress={() => setScheduling(task)} /> : null}
                          {task.scheduledFor ? (
                            <Link href={{ pathname: "/(tabs)/plan/calendar", params: { area: task.area, day: task.scheduledFor.slice(0, 10) } }} asChild>
                              <Pressable style={styles.linkButton}><Text style={styles.link}>View in Calendar</Text></Pressable>
                            </Link>
                          ) : null}
                          <ActionChip label={done ? "Reopen task" : "Complete task"} onPress={() => void dispatch({ type: "toggle-task", id: task.id })} />
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null;
              })}
            </>
          )}
        </View>
      </LifeToolPage>
      {editor ? <FaithEditor editor={editor} today={today} onClose={() => setEditor(null)} /> : null}
      {adding ? <CommitmentEditor onClose={() => setAdding(false)} /> : null}
      {scheduling ? <ScheduleTaskSheet day={today} available={[]} task={scheduling} heading="Schedule commitment"
        onClose={() => setScheduling(null)} onSave={() => setScheduling(null)} /> : null}
      {editingTask ? <QuickCaptureSheet task={editingTask} onClose={() => setEditingTask(null)} /> : null}
    </>
  );
}

function EditHeading({ title, label, onPress }: { title: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.row} onPress={onPress}>
      <Text style={styles.heading}>{title}</Text><PencilSimple size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12, marginTop: 10 },
  card: { padding: 14, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  heading: { color: colors.foreground, fontSize: 17, fontFamily: fonts.semibold, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  linkButton: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
