"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  MOCK_USER,
  MOCK_TASKS,
  MOCK_NOTES,
  MOCK_STUDY_ROOMS,
  MOCK_CHAT_MESSAGES,
  type MockUser,
  type MockTask,
  type MockNote,
  type MockStudyRoom,
  type MockChatMessage,
  type TaskStatus,
} from "./mock-data";

const DEMO_MODE_KEY = "cozystudy-demo-mode";

function getStoredDemoMode(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const v = localStorage.getItem(DEMO_MODE_KEY);
    return v !== "false";
  } catch {
    return true;
  }
}

function setStoredDemoMode(value: boolean): void {
  try {
    localStorage.setItem(DEMO_MODE_KEY, String(value));
  } catch {
    // ignore
  }
}

interface DemoContextValue {
  isDemoMode: boolean;
  setDemoMode: (value: boolean) => void;
  user: MockUser | null;
  tasks: MockTask[];
  notes: MockNote[];
  rooms: MockStudyRoom[];
  chatMessages: MockChatMessage[];
  setTasks: (tasks: MockTask[] | ((prev: MockTask[]) => MockTask[])) => void;
  setNotes: (notes: MockNote[] | ((prev: MockNote[]) => MockNote[])) => void;
  toggleTaskStatus: (taskId: string) => void;
  addTask: (task: Omit<MockTask, "id" | "created_at" | "completed_at">) => void;
  addNote: (note: Omit<MockNote, "id" | "created_at" | "updated_at">) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [isDemoMode, setIsDemoModeState] = useState(getStoredDemoMode);
  const [tasks, setTasksState] = useState<MockTask[]>(MOCK_TASKS);
  const [notes, setNotesState] = useState<MockNote[]>(MOCK_NOTES);

  const setDemoMode = useCallback((value: boolean) => {
    setIsDemoModeState(value);
    setStoredDemoMode(value);
  }, []);

  const setTasks = useCallback((arg: MockTask[] | ((prev: MockTask[]) => MockTask[])) => {
    setTasksState(arg);
  }, []);

  const setNotes = useCallback((arg: MockNote[] | ((prev: MockNote[]) => MockNote[])) => {
    setNotesState(arg);
  }, []);

  const toggleTaskStatus = useCallback((taskId: string) => {
    setTasksState((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const next: TaskStatus =
          t.status === "COMPLETED" ? "TODO" : t.status === "TODO" ? "IN_PROGRESS" : "COMPLETED";
        return {
          ...t,
          status: next,
          completed_at: next === "COMPLETED" ? new Date().toISOString() : null,
        };
      })
    );
  }, []);

  const addTask = useCallback(
    (task: Omit<MockTask, "id" | "created_at" | "completed_at">) => {
      const newTask: MockTask = {
        ...task,
        id: `task-${Date.now()}`,
        created_at: new Date().toISOString(),
        completed_at: null,
      };
      setTasksState((prev) => [...prev, newTask]);
    },
    []
  );

  const addNote = useCallback(
    (note: Omit<MockNote, "id" | "created_at" | "updated_at">) => {
      const now = new Date().toISOString();
      const newNote: MockNote = {
        ...note,
        id: `note-${Date.now()}`,
        created_at: now,
        updated_at: now,
      };
      setNotesState((prev) => [...prev, newNote]);
    },
    []
  );

  const value = useMemo<DemoContextValue>(
    () => ({
      isDemoMode,
      setDemoMode,
      user: isDemoMode ? MOCK_USER : null,
      tasks,
      notes,
      rooms: MOCK_STUDY_ROOMS,
      chatMessages: MOCK_CHAT_MESSAGES,
      setTasks,
      setNotes,
      toggleTaskStatus,
      addTask,
      addNote,
    }),
    [
      isDemoMode,
      tasks,
      notes,
      setTasks,
      setNotes,
      toggleTaskStatus,
      addTask,
      addNote,
    ]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error("useDemo must be used within DemoProvider");
  }
  return ctx;
}

export function useIsDemoMode(): boolean {
  const ctx = useContext(DemoContext);
  return ctx?.isDemoMode ?? true;
}
