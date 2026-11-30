import { openDatabaseAsync } from "expo-sqlite";
import type { PlannerRepository } from "./repository";
import { openSqliteRepository } from "./sqlite";

let opening: Promise<PlannerRepository> | undefined;

async function open() {
  const db = await openDatabaseAsync("limiqo-planner.db");
  try {
    return await openSqliteRepository(db);
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export function openPlannerRepository() {
  opening ??= open().catch((error: unknown) => {
    opening = undefined;
    throw error;
  });
  return opening;
}
