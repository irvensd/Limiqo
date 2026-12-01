import { getDocumentAsync } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";

export const maxFinanceFileBytes = 10 * 1024 * 1024;

export async function pickFinanceFile(): Promise<string | null> {
  const result = await getDocumentAsync({ copyToCacheDirectory: true, type: "*/*" });
  if (result.canceled) return null;
  const file = new File(result.assets[0].uri);
  try {
    if (file.size > maxFinanceFileBytes) throw new Error("Choose a file smaller than 10 MB.");
    return await file.text();
  } finally {
    if (file.exists) file.delete();
  }
}

export async function saveFinanceFile(name: string, text: string, mimeType: string) {
  if (!await isAvailableAsync()) throw new Error("File sharing is unavailable on this device.");
  const folder = new Directory(Paths.cache, "finance-export");
  folder.create({ idempotent: true });
  const file = new File(folder, name);
  file.create({ overwrite: true });
  try {
    file.write(text);
    await shareAsync(file.uri, { dialogTitle: "Save Finance file", mimeType });
  } finally {
    if (file.exists) file.delete();
  }
}
