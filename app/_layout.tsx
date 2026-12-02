import "react-native-gesture-handler";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  useFonts,
} from "@expo-google-fonts/dm-sans";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { Wordmark } from "@/components/Brand";
import CaptureIdeaModal from "@/components/CaptureIdeaModal";
import CreateGoalModal from "@/components/CreateGoalModal";
import CreateProjectModal from "@/components/CreateProjectModal";
import QuietNotice from "@/components/QuietNotice";
import ReminderSync from "@/components/ReminderSync";
import PrimaryButton from "@/components/PrimaryButton";
import { Subtitle, Title } from "@/components/Type";
import { colors } from "@/constants/theme";
import { StoreProvider, useStore } from "@/lib/store";
import { UIProvider, useUI } from "@/lib/ui";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = {
  initialRouteName: "index",
};

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.sidebar,
    text: colors.foreground,
    border: colors.border,
    primary: colors.primary,
  },
};

export default function RootLayout() {
  const [loaded, error] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <StoreProvider>
          <UIProvider>
            <StoreGate>
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="reset-password" />
                <Stack.Screen name="project/[id]" />
                <Stack.Screen name="finance" />
                <Stack.Screen name="career" />
                <Stack.Screen name="job-applications" />
                <Stack.Screen name="learning" />
                <Stack.Screen name="portfolio" />
                <Stack.Screen name="milestones" />
                <Stack.Screen name="fitness" />
                <Stack.Screen name="nutrition" />
                <Stack.Screen name="faith" />
                <Stack.Screen name="personal" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="data" />
              </Stack>
              <Modals />
              <ReminderSync />
              <QuietNotice />
            </StoreGate>
          </UIProvider>
        </StoreProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function StoreGate({ children }: { children: ReactNode }) {
  const { ready, startupError, reloadPlanner } = useStore();
  useEffect(() => {
    if (ready || startupError) void SplashScreen.hideAsync();
  }, [ready, startupError]);

  if (startupError) {
    return (
      <SafeAreaView style={styles.setupScreen}>
        <ScrollView contentContainerStyle={styles.setupContent}>
          <Wordmark width={156} style={styles.setupWordmark} />
          <Title>Planner unavailable</Title>
          <Subtitle>{startupError}</Subtitle>
          <PrimaryButton label="Try again" showPlus={false} onPress={reloadPlanner} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!ready) return null;
  return children;
}

function Modals() {
  const { creation, closeCreation } = useUI();
  if (!creation) return null;
  const props = { open: true, onClose: closeCreation, defaultArea: creation.area };
  if (creation.kind === "project") return <CreateProjectModal {...props} />;
  if (creation.kind === "goal") return <CreateGoalModal {...props} />;
  return <CaptureIdeaModal {...props} />;
}

const styles = StyleSheet.create({
  setupScreen: { flex: 1 },
  setupContent: { flexGrow: 1, justifyContent: "center", padding: 28 },
  setupWordmark: { marginBottom: 24 },
});
