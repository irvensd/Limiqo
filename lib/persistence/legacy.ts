import AsyncStorage from "@react-native-async-storage/async-storage";
import { readLegacySnapshot, type ImportPreview } from "./backup";

const PREFIX = "limiqo.v2.";

export type DeviceSnapshot = {
  source: string;
  name: string;
  preview: ImportPreview | null;
};

export async function readDeviceSnapshots(): Promise<DeviceSnapshot[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX) && key.length > PREFIX.length);
  const snapshots = await AsyncStorage.multiGet(keys.sort());
  return snapshots.map(([source, raw], index) => {
    const fallback = `Saved planner ${index + 1}`;
    try {
      if (raw === null) throw new Error("Snapshot is missing.");
      const preview = readLegacySnapshot(raw);
      return { source, name: preview.state.user.name.trim() || fallback, preview };
    } catch {
      return { source, name: fallback, preview: null };
    }
  });
}
