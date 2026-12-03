import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { floatingTab } from "@/constants/theme";

export default function useFloatingTabMetrics() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const bottom = Math.max(safeBottom, 12) + floatingTab.bottomGap;
  const height = fontScale > 1.2 ? 72 : floatingTab.height;
  const dock = bottom + height;
  return { bottom, height, dock, clearance: Math.max(floatingTab.clearance, dock + 24) };
}
