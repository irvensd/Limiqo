import { Check, PencilSimple, Target } from "phosphor-react-native";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import AreaDot from "@/components/AreaDot";
import { colors, fonts } from "@/constants/theme";
import type { Task } from "@/lib/data";
import TaskTimingSummary from "@/components/TaskTimingSummary";

const ease = Easing.out(Easing.cubic);

export default function TodayTask({
  task,
  next,
  scheduledFor,
  goalTitle,
  projectTitle,
  onToggle,
  onOpenSlot,
  onOpenGoal,
  onOpenProject,
}: {
  task: Task;
  next: boolean;
  scheduledFor?: string;
  goalTitle?: string;
  projectTitle?: string;
  onToggle: () => void;
  onOpenSlot: () => void;
  onOpenGoal?: () => void;
  onOpenProject?: () => void;
}) {
  const fromTitle = goalTitle ?? projectTitle;
  const onOpenFrom = goalTitle ? onOpenGoal : onOpenProject;
  const progress = useSharedValue(task.done ? 1 : 0);
  const press = useSharedValue(1);
  const bounce = useSharedValue(1);

  useEffect(() => {
    progress.value = withTiming(task.done ? 1 : 0, { duration: 320, easing: ease });
    bounce.value = task.done
      ? withSequence(
          withSpring(1.18, { damping: 14, stiffness: 260, mass: 0.6 }),
          withSpring(1, { damping: 16, stiffness: 180 }),
        )
      : withSpring(1, { damping: 18, stiffness: 200 });
  }, [bounce, progress, task.done]);

  const circleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: press.value * bounce.value }],
    backgroundColor: interpolateColor(progress.value, [0, 1], ["transparent", colors.primary]),
    borderColor: interpolateColor(progress.value, [0, 1], ["rgba(150,157,148,0.7)", colors.primary]),
  }), [press, bounce, progress]);

  const checkStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.55 + progress.value * 0.45 }],
  }), [progress]);

  const titleStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [colors.foreground, colors.mutedForeground]),
    opacity: 1 - progress.value * 0.12,
  }), [progress]);

  return (
    <View style={styles.row}>
      <Pressable
        onPressIn={() => {
          press.value = withTiming(0.88, { duration: 90 });
        }}
        onPressOut={() => {
          press.value = withSpring(1, { damping: 16, stiffness: 240 });
        }}
        onPress={onToggle}
        style={styles.target}
        accessibilityRole="checkbox"
        aria-checked={task.done}
        accessibilityLabel={`${task.done ? "Reopen" : "Complete"} ${task.title}`}
      >
        <Animated.View style={[styles.check, circleStyle]}>
          <Animated.View style={checkStyle}>
            <Check size={14} color={colors.primaryForeground} weight="bold" />
          </Animated.View>
        </Animated.View>
      </Pressable>
      <View style={styles.rowBody}>
        {next ? <Text style={styles.next}>Next priority</Text> : null}
        <Animated.Text style={[styles.task, titleStyle, task.done && styles.strike]}>
          {task.title}
        </Animated.Text>
        <TaskTimingSummary task={task} scheduledFor={scheduledFor} style={styles.timing} />
        <View style={styles.areaWrap}>
          <AreaDot area={task.area} />
        </View>
        {fromTitle ? (
          <Pressable
            onPress={onOpenFrom}
            style={styles.from}
            accessibilityRole="button"
            accessibilityLabel={`From ${fromTitle}`}
          >
            <Target size={12} color={colors.mutedForeground} />
            <Text style={styles.fromText}>From {fromTitle}</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable onPress={onOpenSlot} style={styles.target} accessibilityRole="button"
        accessibilityLabel={`Edit ${task.title} on Today`}>
        <PencilSimple size={17} color={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingVertical: 11,
  },
  rowBody: { flex: 1 },
  target: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  next: { color: colors.primary, fontSize: 12, fontFamily: fonts.semibold, marginBottom: 3 },
  timing: { marginTop: 4 },
  task: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fonts.medium,
    letterSpacing: -0.3,
  },
  strike: {
    textDecorationLine: "line-through",
    textDecorationColor: colors.mutedForeground,
  },
  areaWrap: { marginTop: 8, flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  from: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  fromText: {
    flexShrink: 1,
    color: colors.mutedForeground,
    fontSize: 12,
    fontFamily: fonts.medium,
  },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
