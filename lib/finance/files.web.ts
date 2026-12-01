export const maxFinanceFileBytes = 10 * 1024 * 1024;

export function pickFinanceFile(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.json,text/csv,application/json";
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (file.size > maxFinanceFileBytes) return reject(new Error("Choose a file smaller than 10 MB."));
      try { resolve(await file.text()); } catch { reject(new Error("Couldn’t read the file.")); }
    }, { once: true });
    input.click();
  });
}

export async function saveFinanceFile(name: string, text: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
