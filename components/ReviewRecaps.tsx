import { useMemo, useState, type ReactNode } from "react";
import { CaretLeft, CaretRight, Check } from "phosphor-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import ActionChip from "@/components/ActionChip";
import PrimaryButton from "@/components/PrimaryButton";
import WeeklyReview from "@/components/WeeklyReview";
import { fieldStyles } from "@/components/fields";
import { colors, fonts } from "@/constants/theme";
import { localDateKey } from "@/lib/helpers";
import {
  buildReviewDraft, reviewEnd, reviewKey, reviewNoteLimit, reviewStart,
  type ReviewActivity, type ReviewKind, type ReviewTask, type SavedReview,
} from "@/lib/review-history";
import { formatCalendarDay, shiftCalendarDay } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

const dateLabel = (day: string) => formatCalendarDay(day, { month: "short", day: "numeric" });

function periodLabel(kind: ReviewKind, start: string) {
  const full = { month: "short", day: "numeric", year: "numeric" } as const;
  if (kind === "daily") return formatCalendarDay(start, { ...full, weekday: "short" });
  const end = reviewEnd(kind, start);
  const first = start.slice(0, 4) === end.slice(0, 4) ? dateLabel(start) : formatCalendarDay(start, full);
  return first + " – " + formatCalendarDay(end, full);
}

export function ReviewPeriod({ kind, onViewSaved }: { kind: ReviewKind; onViewSaved: (key: string) => void }) {
  const { now } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const current = reviewStart(kind, localDateKey(now));
  const start = selected && selected < current ? selected : current;
  const step = kind === "daily" ? 1 : 7;
  const interval = kind === "daily" ? "day" : "week";

  return (
    <View style={styles.stack}>
      <View style={styles.period}>
        <Pressable accessibilityRole="button" accessibilityLabel={"Previous " + interval} style={styles.navigation}
          onPress={() => setSelected(shiftCalendarDay(start, -step))}>
          <CaretLeft size={20} color={colors.foreground} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.periodLabel}>{periodLabel(kind, start)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={"Next " + interval} disabled={start === current}
          style={[styles.navigation, start === current && styles.disabled]}
          onPress={() => setSelected(shiftCalendarDay(start, step))}>
          <CaretRight size={20} color={colors.foreground} />
        </Pressable>
      </View>
      <ReviewEditor key={start} kind={kind} start={start} onViewSaved={onViewSaved} />
      {kind === "weekly" && start === current ? <WeeklyReview /> : null}
    </View>
  );
}

function ReviewEditor({ kind, start, onViewSaved }: {
  kind: ReviewKind; start: string; onViewSaved: (key: string) => void;
}) {
  const { state, now, dispatch } = useStore();
  const { say } = useUI();
  const draft = useMemo(() => buildReviewDraft(state, now, kind, start), [state, now, kind, start]);
  const [note, setNote] = useState(draft.saved?.note ?? "");
  const [chosen, setChosen] = useState(() => new Set(draft.saved?.carryForward.map(({ taskId }) => taskId)));
  const [busy, setBusy] = useState(false);
  const savedKey = draft.saved ? reviewKey(draft.saved) : null;

  function toggle(taskId: string) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    try {
      if (await dispatch({ type: "save-review", kind, start, carryTaskIds: [...chosen], note })) {
        say(draft.saved ? "Review updated." : "Review saved to History.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ReviewActivityPanel completed={draft.completed} slipped={draft.slipped}
        emptyCompleted="No tasks were completed in this period." emptySlipped="No missed commitments or unfinished priorities recorded." />
      <ReviewCard title="Carry forward">
        {draft.carry.length ? (
          <>
            <Text style={styles.detail}>Choose open tasks to bring into a later review.</Text>
            {draft.carry.map((task) => {
              const checked = chosen.has(task.taskId);
              return (
                <Pressable key={task.taskId} accessibilityRole="checkbox" accessibilityLabel={"Carry forward " + task.title}
                  accessibilityState={{ checked }} aria-checked={checked} onPress={() => toggle(task.taskId)} style={styles.choice}>
                  <View style={[styles.check, checked && styles.checked]}>
                    {checked ? <Check size={15} weight="bold" color={colors.primaryForeground} /> : null}
                  </View>
                  <TaskSummary task={task} suffix={task.fromEarlierReview ? "From an earlier review" : undefined} />
                </Pressable>
              );
            })}
          </>
        ) : <Text style={styles.detail}>No open tasks to carry forward from this period.</Text>}
      </ReviewCard>
      <ReviewCard title="Reflection">
        <TextInput accessibilityLabel="Review notes" placeholder="Add a note (optional)" placeholderTextColor={colors.mutedForeground}
          multiline maxLength={reviewNoteLimit} value={note} onChangeText={setNote} style={[fieldStyles.input, fieldStyles.multiline, styles.note]} />
        <View style={styles.actions}>
          <PrimaryButton label={draft.saved ? "Update review" : "Save " + kind + " review"} showPlus={false} disabled={busy} onPress={save} />
          {savedKey ? <ActionChip label="View saved review" onPress={() => onViewSaved(savedKey)} /> : null}
        </View>
      </ReviewCard>
    </>
  );
}

export function SavedReviews({ selectedKey, onSelect }: { selectedKey: string | null; onSelect: (key: string | null) => void }) {
  const { state } = useStore();
  const [limit, setLimit] = useState(12);
  const reviews = [...state.reviewHistory.saved].sort((a, b) =>
    b.start.localeCompare(a.start) || b.savedAt.localeCompare(a.savedAt));
  const selected = reviews.find((review) => reviewKey(review) === selectedKey);

  if (selected) return <SavedReviewDetail review={selected} onBack={() => onSelect(null)} />;
  return (
    <View style={styles.stack}>
      {!reviews.length ? <Text style={styles.detail}>Save a daily or weekly review to find it here.</Text> : null}
      {reviews.slice(0, limit).map((review) => {
        const label = periodLabel(review.kind, review.start);
        const kind = review.kind === "daily" ? "Daily review" : "Weekly review";
        return (
          <Pressable key={reviewKey(review)} accessibilityRole="button" accessibilityLabel={kind + " " + label}
            style={[styles.card, styles.historyRow]} onPress={() => onSelect(reviewKey(review))}>
            <View style={styles.task}>
              <Text style={styles.value}>{label}</Text>
              <Text style={styles.detail}>{kind} · {review.completed.length} done · {review.slipped.length} slipped · {review.carryForward.length} carried forward</Text>
            </View>
            <CaretRight color={colors.mutedForeground} size={18} />
          </Pressable>
        );
      })}
      {reviews.length > limit ? <ActionChip label="Show earlier reviews" onPress={() => setLimit(limit + 12)} /> : null}
    </View>
  );
}

function SavedReviewDetail({ review, onBack }: { review: SavedReview; onBack: () => void }) {
  const title = review.kind === "daily" ? "Daily review" : "Weekly review";
  return (
    <View style={styles.stack}>
      <View style={styles.actions}>
        <ActionChip label="All reviews" onPress={onBack} />
      </View>
      <Text accessibilityRole="header" style={styles.periodLabel}>{periodLabel(review.kind, review.start)}</Text>
      <Text style={styles.detail}>{title} · Saved {new Date(review.savedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</Text>
      <ReviewActivityPanel completed={review.completed} slipped={review.slipped}
        emptyCompleted="No completed tasks recorded." emptySlipped="No slipped tasks recorded." />
      <ReviewCard title="Carried forward">
        {review.carryForward.length ? review.carryForward.map((task) => <TaskSummary key={task.taskId} task={task} />)
          : <Text style={styles.detail}>No tasks selected.</Text>}
      </ReviewCard>
      {review.note ? <ReviewCard title="Reflection"><Text style={styles.value}>{review.note}</Text></ReviewCard> : null}
    </View>
  );
}

function ReviewActivityPanel({ completed, slipped, emptyCompleted, emptySlipped }: {
  completed: ReviewActivity[];
  slipped: ReviewActivity[];
  emptyCompleted: string;
  emptySlipped: string;
}) {
  return (
    <View style={[styles.card, styles.activity]}>
      <ActivityGroup title="What got done" entries={completed} empty={emptyCompleted} />
      <View style={styles.divider} />
      <ActivityGroup title="What slipped" entries={slipped} empty={emptySlipped} />
    </View>
  );
}

function ActivityGroup({ title, entries, empty }: { title: string; entries: ReviewActivity[]; empty: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.group}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
        <Text style={styles.count}>{entries.length}</Text>
      </View>
      {entries.length ? (expanded ? entries : entries.slice(0, 5)).map((entry) =>
        <TaskSummary key={entry.taskId} task={entry} suffix={dateLabel(entry.day)} />) : <Text style={styles.detail}>{empty}</Text>}
      {entries.length > 5 ? (
        <View style={styles.actions}>
          <ActionChip label={expanded ? "Show fewer" : "Show all " + entries.length} onPress={() => setExpanded(!expanded)} />
        </View>
      ) : null}
    </View>
  );
}

function ReviewCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function TaskSummary({ task, suffix }: { task: ReviewTask; suffix?: string }) {
  return (
    <View style={styles.task}>
      <Text style={styles.value}>{task.title}</Text>
      <Text style={styles.detail}>{suffix ? task.area + " · " + suffix : task.area}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { marginTop: 16, gap: 12 },
  period: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 4, borderRadius: 27, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.sidebar },
  navigation: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.38 },
  periodLabel: { flexShrink: 1, color: colors.foreground, fontFamily: fonts.semibold, fontSize: 17, textAlign: "center" },
  card: { padding: 14, gap: 10, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  activity: { gap: 12 },
  group: { gap: 6 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  cardTitle: { flexShrink: 1, color: colors.foreground, fontFamily: fonts.semibold, fontSize: 16 },
  count: { minWidth: 26, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 13, overflow: "hidden", textAlign: "center", color: colors.foreground, backgroundColor: colors.secondary, fontFamily: fonts.medium, fontSize: 13 },
  note: { borderRadius: 14, backgroundColor: colors.background },
  task: { flexShrink: 1, gap: 2 },
  value: { color: colors.foreground, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  detail: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  choice: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: colors.mutedForeground, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  historyRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 56 },
});
