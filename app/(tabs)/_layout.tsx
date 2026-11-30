import { ListChecks, ClipboardText, PlusCircle, SquaresFour, SunDim } from "phosphor-react-native";
import { Redirect, Tabs } from "expo-router";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, floatingTab, fonts } from "@/constants/theme";
import { useStore } from "@/lib/store";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { state } = useStore();
  const bottom = Math.max(insets.bottom, 12) + floatingTab.bottomGap;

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
          height: floatingTab.height,
          marginHorizontal: floatingTab.sideInset,
          borderRadius: floatingTab.height / 2,
          backgroundColor: colors.sidebar,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: colors.border,
          paddingTop: 6,
          paddingBottom: 6,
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
        tabBarItemStyle: {
          paddingVertical: 4,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.medium,
          fontSize: 10,
          letterSpacing: 0.2,
        },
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
