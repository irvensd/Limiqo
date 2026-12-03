import { useState } from "react";
import { Link, Redirect } from "expo-router";
import { PencilSimple } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import LifeToolPage from "@/components/LifeToolPage";
import FilterChoices from "@/components/FilterChoices";
import ScheduleTaskSheet from "@/components/ScheduleTaskSheet";
import TaskTimingSummary from "@/components/TaskTimingSummary";
import { SectionLabel } from "@/components/Type";
import { PersonalItemEditor, PersonalNoteEditor } from "@/components/personal/PersonalEditors";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import { localDateKey } from "@/lib/helpers";
import { personalKinds, personalNeedsDate, type PersonalItem, type PersonalNote } from "@/lib/personal";
import { formatCalendarDay, formatScheduleTime } from "@/lib/schedule";
import { useStore } from "@/lib/store";

const views = [{ value: "items", title: "Items" }, { value: "notes", title: "Notes" }] as const;

type Edit =
  | { type: "item"; item?: PersonalItem; task?: Task }
  | { type: "note"; note?: PersonalNote };

const calendarDay = (task: Task) => task.scheduledFor?.slice(0, 10) ?? task.dueDate;

export default function PersonalScreen() {
  const { state, dispatch, now } = useStore();
  const [view, setView] = useState<(typeof views)[number]["value"]>("items");
  const [editor, setEditor] = useState<Edit | null>(null);
  const [scheduling, setScheduling] = useState<Task | null>(null);
  if (!state.user.onboarded) return <Redirect href="/" />;

  const taskById = new Map(state.tasks.map((task) => [task.id, task]));
  const records = state.personal.items.flatMap((item) => {
    const task = taskById.get(item.taskId);
    return task ? [{ item, task }] : [];
  });
  const open = records.filter(({ task }) => !task.done).sort((a, b) =>
    (calendarDay(a.task) ?? "9999-99-99").localeCompare(calendarDay(b.task) ?? "9999-99-99") ||
    (a.task.scheduledFor ?? "").localeCompare(b.task.scheduledFor ?? "") || b.task.order - a.task.order);
  const completed = records.filter(({ task }) => task.done).sort((a, b) =>
    (b.task.completedAt ?? "").localeCompare(a.task.completedAt ?? ""));

  const next = open[0]?.task;
  const nextDay = next && calendarDay(next);
  return (
    <>
      <LifeToolPage title="Personal"
        action={view === "items" ? { label: "Add item", onPress: () => setEditor({ type: "item" }) }
          : { label: "Add note", onPress: () => setEditor({ type: "note" }) }}
        attention={{
          title: nextDay && nextDay < localDateKey(now) ? "Overdue item" : "Next personal item",
          detail: next ? [next.title, nextDay && formatCalendarDay(nextDay, { month: "short", day: "numeric" }),
            next.scheduledFor && formatScheduleTime(next.scheduledFor)].filter(Boolean).join(" · ") : "No open personal items.",
        }}>
        <View style={styles.list}>
          <FilterChoices label="Personal sections" choices={views} value={view} onChange={setView} />
          {view === "items" ? (
            <>
              {records.length === 0 ? (
                <Text style={styles.detail}>Add appointments, important dates, follow-ups, responsibilities, and routines.</Text>
              ) : null}
              {[{ title: "Open", records: open }, { title: "Completed", records: completed }].map((group) =>
                group.records.length ? (
                  <View key={group.title} style={styles.list}>
                    <SectionLabel>{group.title}</SectionLabel>
                    {group.records.map(({ item, task }) => {
                      const kind = personalKinds.find(({ value }) => value === item.kind)?.title;
                      const day = calendarDay(task);
                      const hasEventDate = Boolean(day && (task.scheduledFor || personalNeedsDate(item.kind)));
                      return (
                        <View key={task.id} style={styles.card}>
                          <Text style={styles.detail}>{[kind, item.person].filter(Boolean).join(" · ")}</Text>
                          <EditHeading title={task.title} label={"Edit " + task.title} onPress={() => setEditor({ type: "item", item, task })} />
                          {day && hasEventDate ? (
                            <Text style={styles.detail}>
                              {formatCalendarDay(day, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                              {" · "}{task.scheduledFor ? formatScheduleTime(task.scheduledFor) : "All day"}
                            </Text>
                          ) : null}
                          <TaskTimingSummary task={hasEventDate && day === task.dueDate ? { ...task, dueDate: null } : task} />
                          {item.details ? <Text style={styles.body} numberOfLines={4}>{item.details}</Text> : null}
                          <View style={styles.actions}>
                            {!task.done ? (
                              <ActionChip label={task.scheduledFor ? "Edit schedule" : day ? "Set time" : "Schedule"}
                                accessibilityLabel={(task.scheduledFor ? "Edit schedule for " : "Schedule ") + task.title}
                                onPress={() => setScheduling(task)} />
                            ) : null}
                            <ActionChip label={task.done ? "Reopen" : "Complete"}
                              accessibilityLabel={(task.done ? "Reopen " : "Complete ") + task.title}
                              onPress={() => void dispatch({ type: "toggle-task", id: task.id })} />
                            {day ? (
                              <Link href={{ pathname: "/(tabs)/plan/calendar", params: { area: task.area, day } }} asChild>
                                <Pressable style={styles.linkButton} accessibilityLabel={"View " + task.title + " in Calendar"}>
                                  <Text style={styles.link}>View in Calendar</Text>
                                </Pressable>
                              </Link>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null,
              )}
            </>
          ) : (
            <>
              {state.personal.notes.length === 0 ? <Text style={styles.detail}>Keep notes you want to refer back to here.</Text> : null}
              {[...state.personal.notes].reverse().map((note) => (
                <View key={note.id} style={styles.card}>
                  <EditHeading title={note.title} label={"Edit note " + note.title} onPress={() => setEditor({ type: "note", note })} />
                  {note.body ? <Text style={styles.body} numberOfLines={4}>{note.body}</Text> : null}
                </View>
              ))}
            </>
          )}
        </View>
      </LifeToolPage>
      {editor?.type === "item" ? <PersonalItemEditor item={editor.item} task={editor.task} onClose={() => setEditor(null)} /> : null}
      {editor?.type === "note" ? <PersonalNoteEditor note={editor.note} onClose={() => setEditor(null)} /> : null}
      {scheduling ? (
        <ScheduleTaskSheet day={scheduling.dueDate ?? localDateKey(now)} available={[]} task={scheduling} heading="Schedule personal item"
          onClose={() => setScheduling(null)} onSave={() => setScheduling(null)} />
      ) : null}
    </>
  );
}

function EditHeading({ title, label, onPress }: { title: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
      <Text style={styles.heading}>{title}</Text>
      <PencilSimple size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12, marginTop: 10 },
  card: { padding: 14, gap: 6, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  heading: { color: colors.foreground, fontSize: 17, fontFamily: fonts.semibold, flexShrink: 1 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  body: { color: colors.foreground, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 4 },
  linkButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
});
