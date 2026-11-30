import type { AppState } from "../data";

export type PlannerDocument = {
  revision: number;
  state: AppState;
  importedSources: string[];
  recovery: string | null;
};

export type PlannerRepository = {
  load(): Promise<PlannerDocument | null>;
  save(previous: PlannerDocument | null, next: PlannerDocument): Promise<void>;
};

export class PlannerConflict extends Error {}
