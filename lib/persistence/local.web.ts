import { parseSnapshot } from "./backup";
import { PlannerConflict, type PlannerDocument, type PlannerRepository } from "./repository";

const KEY = "limiqo.planner.web.v1";

function read(): PlannerDocument | null {
  const raw = window.localStorage.getItem(KEY);
  if (raw === null) return null;
  const document = JSON.parse(raw) as PlannerDocument;
  if (!Number.isSafeInteger(document.revision) || !Array.isArray(document.importedSources)
    || !document.importedSources.every((source) => typeof source === "string")
    || (document.recovery !== null && typeof document.recovery !== "string")) {
    throw new Error("The saved planner has invalid metadata.");
  }
  return { ...document, state: parseSnapshot(document.state).state };
}

export async function openPlannerRepository(): Promise<PlannerRepository> {
  return {
    async load() {
      return read();
    },
    async save(previous, next) {
      function write() {
        if (read()?.revision !== previous?.revision) throw new PlannerConflict();
        window.localStorage.setItem(KEY, JSON.stringify(next));
      }
      if (navigator.locks) await navigator.locks.request(KEY, write);
      else write();
    },
  };
}
