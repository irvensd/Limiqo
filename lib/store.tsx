import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createSeed, type AppState } from "./data";
import { advanceDay, plannerReducer, type Action } from "./planner";
import { encodeBackup, forToday, mergeImport, type ImportPreview } from "./persistence/backup";
import { openPlannerRepository } from "./persistence/local";
import {
  PlannerConflict,
  type PlannerDocument,
  type PlannerRepository,
} from "./persistence/repository";
import { useNow } from "./useNow";

type ImportOptions = {
  preview: ImportPreview;
  source?: string;
  mode: "merge" | "replace";
};

type StoreValue = {
  state: AppState;
  dispatch: (action: Action) => Promise<boolean>;
  applyImport: (options: ImportOptions) => Promise<boolean>;
  importedSources: string[];
  recovery: string | null;
  ready: boolean;
  startupError: string;
  writeError: string;
  reloadRequired: boolean;
  reloadPlanner: () => void;
  now: Date;
};

type Change = (
  state: AppState,
  previous: PlannerDocument | null,
  now: Date,
) => { state: AppState; importedSources?: string[]; recovery?: string | null };

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const now = useNow();
  const [state, setState] = useState(createSeed);
  const [document, setDocument] = useState<PlannerDocument | null>(null);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [reloadRequired, setReloadRequired] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const repository = useRef<PlannerRepository | null>(null);
  const current = useRef<PlannerDocument | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const reloadPlanner = useCallback(() => {
    setReady(false);
    setStartupError("");
    setWriteError("");
    setReloadRequired(false);
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = queue.current.then(async () => {
      if (cancelled) return;
      try {
        const repo = await openPlannerRepository();
        let saved = await repo.load();
        if (cancelled) return;
        if (saved) {
          const today = advanceDay(saved.state, new Date());
          if (today !== saved.state) {
            const next = { ...saved, revision: saved.revision + 1, state: today };
            await repo.save(saved, next);
            saved = next;
          }
        }
        if (cancelled) return;
        repository.current = repo;
        current.current = saved;
        setDocument(saved);
        setState(saved?.state ?? createSeed());
        setReady(true);
      } catch {
        if (!cancelled) setStartupError("Limiqo couldn’t open this device’s planner. Tap Try again to reopen your saved lists.");
      }
    });
    queue.current = load;
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const commit = useCallback((change: Change) => {
    const operation = queue.current.then(async () => {
      const repo = repository.current;
      if (!repo) return false;
      const previous = current.current;
      const time = new Date();
      const base = previous?.state ?? createSeed("", time);
      try {
        const result = change(base, previous, time);
        if (result.state === base && result.importedSources === undefined && result.recovery === undefined) {
          return true;
        }
        const next: PlannerDocument = {
          revision: (previous?.revision ?? 0) + 1,
          state: result.state,
          importedSources: result.importedSources ?? previous?.importedSources ?? [],
          recovery: result.recovery === undefined ? previous?.recovery ?? null : result.recovery,
        };
        await repo.save(previous, next);
        current.current = next;
        setDocument(next);
        setState(next.state);
        setWriteError("");
        setReloadRequired(false);
        return true;
      } catch (error) {
        const conflict = error instanceof PlannerConflict;
        setReloadRequired(conflict);
        setWriteError(conflict
          ? "The planner changed elsewhere. Tap Reload planner, then try the change again."
          : "This change couldn’t be saved. Try the action again. Your saved lists are still available.");
        return false;
      }
    });
    queue.current = operation;
    return operation;
  }, []);

  const dispatch = useCallback((action: Action) => commit((previous, _document, time) => ({
    state: plannerReducer(advanceDay(previous, time), action, time),
    recovery: action.type === "reset" ? null : undefined,
  })), [commit]);

  const applyImport = useCallback(({ preview, source, mode }: ImportOptions) => commit((previous, saved, time) => {
    const importedSources = saved?.importedSources ?? [];
    if (source && importedSources.includes(source)) return { state: previous };
    const next = mode === "merge" ? mergeImport(previous, preview, time) : forToday(preview, time);
    return {
      state: next.state,
      importedSources: source ? [...importedSources, source] : importedSources,
      recovery: saved ? encodeBackup(saved.state) : null,
    };
  }), [commit]);

  useEffect(() => {
    if (ready && document && advanceDay(state, now) !== state) {
      void commit((previous, _document, time) => ({ state: advanceDay(previous, time) }));
    }
  }, [ready, document, state, now, commit]);

  const value = useMemo<StoreValue>(() => ({
    state,
    dispatch,
    applyImport,
    importedSources: document?.importedSources ?? [],
    recovery: document?.recovery ?? null,
    ready,
    startupError,
    writeError,
    reloadRequired,
    reloadPlanner,
    now,
  }), [state, dispatch, applyImport, document, ready, startupError, writeError, reloadRequired, reloadPlanner, now]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useStore must be used inside StoreProvider.");
  return context;
}
