import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

function configured() {
  if (!url || !key || key === "your-publishable-or-anon-key") return false;
  try {
    const endpoint = new URL(url);
    return ["http:", "https:"].includes(endpoint.protocol)
      && Boolean(endpoint.hostname) && endpoint.hostname !== "your-project.supabase.co";
  } catch {
    return false;
  }
}

export const canImportFromCloud = configured();

export function createImportClient() {
  if (!canImportFromCloud || !url || !key) throw new Error("Cloud import is unavailable in this build.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
