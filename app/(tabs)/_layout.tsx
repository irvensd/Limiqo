import { ListChecks, ClipboardText, PlusCircle, SquaresFour, SunDim } from "phosphor-react-native";
import { Redirect, Tabs } from "expo-router";
import { Platform, StyleSheet, Text } from "react-native";
import useFloatingTabMetrics from "@/components/useFloatingTabMetrics";
import { colors, floatingTab, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";

export default function TabLayout() {
  const { bottom, height } = useFloatingTabMetrics();
  const { state } = useStore();

  if (!state.user.onboarded) return <Redirect href="/" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          position: "absolute",
          bottom,
          height,
          marginHorizontal: floatingTab.sideInset,
          borderRadius: height / 2,
          backgroundColor: colors.sidebar,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: colors.border,
          paddingTop: 3,
          paddingBottom: 3,
          elevation: 16,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.38,
          shadowRadius: 20,
          ...Platform.select({
            android: { overflow: "hidden" },
            default: {},
          }),
        },
        tabBarLabel: ({ children, color }) => (
          <Text maxFontSizeMultiplier={1.35} numberOfLines={1} style={[styles.label, { color }]}>{children}</Text>
        ),
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="today"
        options={{
          title: "Today",
          tabBarIcon: ({ color, focused }) => (
            <SunDim size={22} color={String(color)} weight={focused ? "fill" : "regular"} />
          ),
        }}
      />
      <Tabs.Screen
        name="plan"
        options={{
          title: "Plan",
          tabBarIcon: ({ color, focused }) => (
            <ListChecks size={22} color={String(color)} weight={focused ? "fill" : "regular"} />
          ),
        }}
      />
      <Tabs.Screen
        name="capture"
        options={{
          title: "Capture",
          tabBarIcon: ({ color, focused }) => (
            <PlusCircle size={23} color={String(color)} weight={focused ? "fill" : "regular"} />
          ),
        }}
      />
      <Tabs.Screen
        name="life"
        options={{
          title: "Life",
          tabBarIcon: ({ color, focused }) => (
            <SquaresFour size={22} color={String(color)} weight={focused ? "fill" : "regular"} />
          ),
        }}
      />
      <Tabs.Screen
        name="review"
        options={{
          title: "Review",
          tabBarIcon: ({ color, focused }) => (
            <ClipboardText size={22} color={String(color)} weight={focused ? "fill" : "regular"} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.medium, fontSize: 10, letterSpacing: 0.2, textAlign: "center" },
});
