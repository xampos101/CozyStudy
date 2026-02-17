"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  MOCK_TASKS,
  MOCK_NOTES,
  MOCK_STUDY_ROOMS,
  MOCK_CHAT_MESSAGES,
  type MockUser,
  type MockTask,
  type MockNote,
  type MockStudyRoom,
  type MockChatMessage,
} from "./mock-data";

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

export function DemoProvider({ children }: Readonly<{ children: ReactNode }>) {
  // Live-only mode: retain context shape for compatibility, but disable demo behavior.
  const setDemoMode: DemoContextValue["setDemoMode"] = useCallback(() => {}, []);

  const setTasks: DemoContextValue["setTasks"] = useCallback(() => {}, []);

  const setNotes: DemoContextValue["setNotes"] = useCallback(() => {}, []);

  const toggleTaskStatus: DemoContextValue["toggleTaskStatus"] = useCallback(() => {}, []);

  const addTask: DemoContextValue["addTask"] = useCallback(() => {}, []);

  const addNote: DemoContextValue["addNote"] = useCallback(() => {}, []);

  const value = useMemo<DemoContextValue>(
    () => ({
      isDemoMode: false,
      setDemoMode,
      user: null,
      tasks: MOCK_TASKS,
      notes: MOCK_NOTES,
      rooms: MOCK_STUDY_ROOMS,
      chatMessages: MOCK_CHAT_MESSAGES,
      setTasks,
      setNotes,
      toggleTaskStatus,
      addTask,
      addNote,
    }),
    [
      setDemoMode,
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
  return ctx?.isDemoMode ?? false;
}
