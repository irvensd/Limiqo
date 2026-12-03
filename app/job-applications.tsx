import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { ArrowUpRight, PencilSimple } from "phosphor-react-native";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import FormModal from "@/components/FormModal";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import { fieldStyles, SheetActions } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { applicationStages, nextCareerEvent, jobEventTitle, readJobApplication, type ApplicationStage, type JobApplication, type JobEvent } from "@/lib/career";
import type { Task } from "@/lib/data";
import { localDateKey, uid } from "@/lib/helpers";
import type { Action } from "@/lib/planner";
import { formatCalendarDay, formatScheduleTime } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const stageNames = new Map(applicationStages.map(({ value, title }) => [value, title]));

type Schedule = { applicationId: string; event: JobEvent; draft?: Task };

export default function JobApplicationsScreen() {
  const { state, dispatch, now } = useStore();
  const { say } = useUI();
  const [editor, setEditor] = useState<JobApplication | "new" | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const { jobApplications } = state.career;
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const area = state.areas.find((name) => name.toLowerCase() === "career") ?? "Career";
  const selected = schedule ? schedule.draft ?? tasks.get(schedule.event.taskId) : undefined;
  const today = localDateKey(now);
  const nextEvent = nextCareerEvent(jobApplications, tasks, now);

  function scheduleEvent(application: JobApplication, kind: JobEvent["kind"]) {
    const taskId = uid("t");
    const draft: Task = {
      id: taskId, title: jobEventTitle(application, kind), area, projectId: null, goalId: null, order: 0,
      done: false, today: false,
    };
    setSchedule({ applicationId: application.id, event: { kind, taskId }, draft });
  }

  return (
    <>
      <LifeToolPage title="Job applications" kicker="Career" parent="/career"
        action={{ label: "Add application", onPress: () => setEditor("new") }}
        attention={nextEvent ? {
          title: nextEvent.overdue ? "Overdue follow-up" : nextEvent.kind === "interview" ? "Next interview" : "Next follow-up",
          detail: nextEvent.application.company + " · "
            + formatCalendarDay(nextEvent.scheduledFor.slice(0, 10), { month: "short", day: "numeric" })
            + " at " + formatScheduleTime(nextEvent.scheduledFor),
        } : { title: "Upcoming conversations", detail: "No interviews or follow-ups scheduled." }}>
        <View style={styles.list}>
          {!jobApplications.length ? (
            <Text style={styles.detail}>Add a role you’re interested in, then track your progress and schedule the next conversation.</Text>
          ) : null}
          {jobApplications.map((application) => (
            <View key={application.id} style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Edit application for ${application.company} ${application.role}`}
                style={styles.cardHead} onPress={() => setEditor(application)}>
                <View style={styles.identity}>
                  <Text style={styles.heading}>{application.role}</Text>
                  <Text style={styles.detail}>{application.company}</Text>
                </View>
                <PencilSimple size={17} color={colors.mutedForeground} />
              </Pressable>
              <View style={styles.row}>
                <Text style={styles.stage}>{stageNames.get(application.stage)}</Text>
                {application.url ? (
                  <Pressable accessibilityRole="link" style={styles.linkButton} onPress={() => {
                    void Linking.openURL(application.url).catch(() => say("Couldn’t open the application link."));
                  }}>
                    <Text style={styles.link}>Open application link</Text>
                    <ArrowUpRight size={15} color={colors.primary} />
                  </Pressable>
                ) : null}
              </View>
              {application.events.map((event) => {
                const task = tasks.get(event.taskId);
                if (!task) return null;
                const label = event.kind === "interview" ? "Interview" : "Follow-up";
                const date = task.scheduledFor?.slice(0, 10);
                const detail = task.scheduledFor && date
                  ? formatCalendarDay(date, { month: "short", day: "numeric", year: "numeric" }) + " · " + formatScheduleTime(task.scheduledFor)
                  : "No time set";
                return (
                  <View key={event.taskId} style={styles.event}>
                    <Pressable style={styles.eventEdit} accessibilityRole="button" accessibilityLabel={`Edit ${label.toLowerCase()} time for ${application.company}`}
                      onPress={() => setSchedule({ applicationId: application.id, event })}>
                      <Text style={styles.eventTitle}>{label}{task.done ? " · Completed" : ""}</Text>
                      <Text style={styles.detail}>{detail}</Text>
                    </Pressable>
                    {date ? (
                      <Link href={{ pathname: "/(tabs)/plan/calendar", params: { day: date } }} asChild>
                        <Pressable style={styles.linkButton} accessibilityLabel={`View ${label.toLowerCase()} for ${application.company} in Calendar`}>
                          <Text style={styles.link}>Calendar</Text>
                          <ArrowUpRight size={14} color={colors.primary} />
                        </Pressable>
                      </Link>
                    ) : null}
                  </View>
                );
              })}
              <View style={styles.actions}>
                <ActionChip label="Schedule interview" onPress={() => scheduleEvent(application, "interview")} />
                <ActionChip label="Schedule follow-up" onPress={() => scheduleEvent(application, "follow-up")} />
              </View>
            </View>
          ))}
        </View>
      </LifeToolPage>
      {editor ? <ApplicationEditor application={editor === "new" ? undefined : editor} dispatch={dispatch} onClose={() => setEditor(null)} /> : null}
      {schedule && selected ? (
        <ScheduleTaskSheet task={selected} day={today} available={[]} onClose={() => setSchedule(null)} onSave={() => setSchedule(null)}
          onCreate={schedule.draft ? (scheduledFor, planning) => dispatch({
            type: "schedule-job-event", id: schedule.applicationId, event: schedule.event, scheduledFor, planning,
          }) : undefined} />
      ) : null}
    </>
  );
}

function ApplicationEditor({ application, dispatch, onClose }: {
  application?: JobApplication;
  dispatch: (action: Action) => Promise<boolean>;
  onClose: () => void;
}) {
  const [company, setCompany] = useState(application?.company ?? "");
  const [role, setRole] = useState(application?.role ?? "");
  const [url, setUrl] = useState(application?.url ?? "");
  const [stage, setStage] = useState<ApplicationStage>(application?.stage ?? "saved");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  async function persist(action: Action) {
    if (await dispatch(action)) onClose();
    else setError("Couldn’t save this change. Try again.");
  }

  async function save() {
    try {
      const item = readJobApplication({ company, role, url, stage, events: [] }, application?.id ?? uid("application"));
      await persist({ type: "save-job-application", application: item });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save the application.");
    }
  }

  return (
    <FormModal open title="Job applications"
      heading={removing ? "Remove application?" : application ? "Edit application" : "Add application"} onClose={onClose}>
      {removing && application ? (
        <>
          <Text style={styles.detail}>Remove the {application.role} application at {application.company} and its linked interviews and follow-ups.</Text>
          <SheetActions confirmLabel="Remove application" onCancel={() => { setRemoving(false); setError(""); }}
            onConfirm={() => persist({ type: "delete-job-application", id: application.id })} />
        </>
      ) : (
        <>
          <Text style={fieldStyles.label}>Company</Text>
          <TextInput accessibilityLabel="Company" value={company} onChangeText={setCompany} maxLength={160} style={fieldStyles.input} />
          <Text style={fieldStyles.label}>Role</Text>
          <TextInput accessibilityLabel="Role" value={role} onChangeText={setRole} maxLength={160} style={fieldStyles.input} />
          <Text style={fieldStyles.label}>Application link (optional)</Text>
          <TextInput accessibilityLabel="Application link" value={url} onChangeText={setUrl} maxLength={2048}
            autoCapitalize="none" autoCorrect={false} inputMode="url" placeholder="https://" placeholderTextColor={colors.mutedForeground} style={fieldStyles.input} />
          <Text style={fieldStyles.label}>Stage</Text>
          <FilterChoices label="Application stage" choices={applicationStages} value={stage} onChange={setStage} />
          <SheetActions confirmLabel="Save application" onCancel={onClose} onConfirm={save} />
          {application ? (
            <Pressable accessibilityRole="button" style={styles.linkButton} onPress={() => { setError(""); setRemoving(true); }}>
              <Text style={styles.detail}>Remove application</Text>
            </Pressable>
          ) : null}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={fieldStyles.hint}>{error}</Text> : null}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, marginTop: 12 },
  card: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  identity: { flex: 1, gap: 3 },
  heading: { color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 },
  stage: { color: colors.accent, fontFamily: fonts.medium, fontSize: 13, backgroundColor: colors.secondary, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  event: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 9 },
  eventEdit: { flex: 1, minHeight: 44, justifyContent: "center", gap: 2 },
  eventTitle: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  linkButton: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
