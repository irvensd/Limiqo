import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  Dimensions,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type KeyboardMetrics,
} from "react-native";
import { useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import StorageNotice from "@/components/StorageNotice";
import useFloatingTabMetrics from "@/components/useFloatingTabMetrics";
import { colors, fonts } from "@/constants/theme";

export default function FormModal({
  open,
  title,
  heading,
  children,
  onClose,
  onShow,
}: {
  open: boolean;
  title: string;
  heading: string;
  children: ReactNode;
  onClose: () => void;
  onShow?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { dock: tabDock } = useFloatingTabMetrics();
  const segments = useSegments();
  const [keyboard, setKeyboard] = useState<KeyboardMetrics | null>();

  useEffect(() => {
    if (!open || Platform.OS === "web") {
      setKeyboard(undefined);
      return;
    }
    setKeyboard(Keyboard.metrics());

    const ios = Platform.OS === "ios";
    const update = (event: Parameters<typeof Keyboard.scheduleLayoutAnimation>[0]) => {
      if (ios) Keyboard.scheduleLayoutAnimation(event);
      setKeyboard(event.endCoordinates);
    };
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", update);
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (event) => {
      if (ios) Keyboard.scheduleLayoutAnimation(event);
      setKeyboard(undefined);
    });
    const change = ios ? Keyboard.addListener("keyboardWillChangeFrame", update) : undefined;
    return () => {
      show.remove();
      hide.remove();
      change?.remove();
    };
  }, [open]);

  // Android resizes the window for the keyboard. iOS reports the keyboard's position in screen coordinates.
  const keyboardInset = Platform.OS === "ios" && keyboard && keyboard.screenY > 0
    ? Math.max(0, Dimensions.get("screen").height - keyboard.screenY) : 0;
  const onTabs = segments[0] === "(tabs)" && !keyboard;
  const dock = onTabs ? tabDock + 8 : keyboardInset;
  const rest = keyboard ? 12 : onTabs ? 20 : Math.max(insets.bottom, 16);

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={onShow}
      statusBarTranslucent
      accessibilityLabel={heading}
    >
      <View style={[styles.overlay, { paddingTop: Math.max(insets.top, 12) + 8, paddingBottom: dock }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} aria-hidden />
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: rest }]}>
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            bounces={false}
          >
            <Text style={styles.kicker}>{title}</Text>
            <Text accessibilityRole="header" style={styles.heading}>{heading}</Text>
            {children}
            <StorageNotice />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.popover,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 24,
    flexShrink: 1,
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    paddingTop: 24,
  },
  kicker: {
    color: colors.mutedForeground,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: fonts.semibold,
    letterSpacing: 2.2,
    textTransform: "uppercase",
    marginBottom: 10,
  },
  heading: {
    color: colors.foreground,
    fontSize: 26,
    lineHeight: 36,
    fontFamily: fonts.semibold,
    letterSpacing: -0.6,
    marginBottom: 20,
    paddingTop: 4,
    paddingLeft: 2,
    paddingRight: 4,
  },
});
