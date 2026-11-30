import { Stack } from "expo-router";
import { colors } from "@/constants/theme";

export const unstable_settings = { initialRouteName: "index" };

export default function WorkspaceStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
