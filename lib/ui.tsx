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

type Creation = { kind: "project" | "idea" | "goal"; area?: string };

type UIContextValue = {
  creation: Creation | null;
  notice: string;
  openProject: (area?: string) => void;
  openIdea: (area?: string) => void;
  openGoal: (area?: string) => void;
  closeCreation: () => void;
  say: (message: string) => void;
};

const UIContext = createContext<UIContextValue | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [creation, setCreation] = useState<Creation | null>(null);
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = useCallback((message: string) => {
    setNotice(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const value = useMemo(
    () => ({
      creation,
      notice,
      openProject: (area?: string) => setCreation({ kind: "project", area }),
      openIdea: (area?: string) => setCreation({ kind: "idea", area }),
      openGoal: (area?: string) => setCreation({ kind: "goal", area }),
      closeCreation: () => setCreation(null),
      say,
    }),
    [creation, notice, say],
  );
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI() {
  const context = useContext(UIContext);
  if (!context) throw new Error("useUI must be used inside UIProvider");
  return context;
}
