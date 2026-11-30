import { Pressable, StyleSheet, Text } from "react-native";
import FormModal from "@/components/FormModal";
import { colors, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";

export default function SwapTodaySheet({
  open,
  incomingTitle,
  onClose,
  onChoose,
}: {
  open: boolean;
  incomingTitle: string;
  onClose: () => void;
  onChoose: (outId: string) => void;
}) {
  return (
    <FormModal open={open} title="Today’s three" heading="Swap onto Today" onClose={onClose}>
      <SwapTodayChoices incomingTitle={incomingTitle} onCancel={onClose} onChoose={onChoose} />
    </FormModal>
  );
}

export function SwapTodayChoices({ incomingTitle, onCancel, onChoose }: {
  incomingTitle: string;
  onCancel: () => void;
  onChoose: (outId: string) => void;
}) {
  const { state } = useStore();
  const todaySlots = state.tasks.filter((task) => task.today && !task.done).sort((a, b) => a.order - b.order);

  return (
    <>
      <Text style={styles.body}>
        Pick an unfinished step to move to Up next. “{incomingTitle}” takes its place.
      </Text>
      {todaySlots.map((task) => (
        <Pressable key={task.id} onPress={() => onChoose(task.id)} style={styles.option} accessibilityRole="button">
          <Text style={styles.title}>{task.title}</Text>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancel}>
        <Text style={styles.quiet}>Cancel</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    color: colors.mutedForeground,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fonts.regular,
    marginBottom: 8,
  },
  option: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingVertical: 14,
  },
  title: {
    color: colors.foreground,
    fontSize: 16,
    fontFamily: fonts.medium,
  },
  cancel: { marginTop: 16, alignSelf: "flex-end" },
  quiet: {
    color: colors.mutedForeground,
    fontSize: 13,
    fontFamily: fonts.regular,
  },
});
