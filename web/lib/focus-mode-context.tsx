"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface FocusModeContextValue {
  isFocusMode: boolean;
  isBrowserFullscreen: boolean;
  setFocusMode: (value: boolean) => void;
  toggleFocusMode: () => void;
  requestBrowserFullscreen: () => Promise<void>;
  exitBrowserFullscreen: () => Promise<void>;
  toggleBrowserFullscreen: () => Promise<void>;
}

const FocusModeContext = createContext<FocusModeContextValue | null>(null);

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function isFullscreenActive(doc: FullscreenDocument): boolean {
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

async function callMaybeAsync(fn: (() => Promise<void> | void) | undefined): Promise<void> {
  if (!fn) return;
  await fn();
}

export function FocusModeProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);

  useEffect(() => {
    const doc = document as FullscreenDocument;

    const handleFullscreenChange = () => {
      const fullscreenNow = isFullscreenActive(doc);
      setIsBrowserFullscreen(fullscreenNow);
      if (!fullscreenNow) {
        setIsFocusMode(false);
      }
    };

    doc.addEventListener("fullscreenchange", handleFullscreenChange);
    doc.addEventListener("webkitfullscreenchange", handleFullscreenChange as EventListener);

    return () => {
      doc.removeEventListener("fullscreenchange", handleFullscreenChange);
      doc.removeEventListener("webkitfullscreenchange", handleFullscreenChange as EventListener);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isFocusMode && !isBrowserFullscreen) {
        setIsFocusMode(false);
      }
    };
    globalThis.addEventListener("keydown", handleKeyDown);
    return () => globalThis.removeEventListener("keydown", handleKeyDown);
  }, [isBrowserFullscreen, isFocusMode]);

  const setFocusMode = useCallback((value: boolean) => {
    setIsFocusMode(value);
  }, []);

  const toggleFocusMode = useCallback(() => {
    setIsFocusMode((prev) => !prev);
  }, []);

  const requestBrowserFullscreen = useCallback(async () => {
    const doc = document as FullscreenDocument;
    const root = document.documentElement as FullscreenElement;
    if (isFullscreenActive(doc)) {
      setIsBrowserFullscreen(true);
      setIsFocusMode(true);
      return;
    }
    try {
      await callMaybeAsync(root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root));
      setIsBrowserFullscreen(true);
      setIsFocusMode(true);
    } catch {
      // If browser fullscreen fails, keep in-app focus mode enabled.
      setIsFocusMode(true);
      setIsBrowserFullscreen(false);
    }
  }, []);

  const exitBrowserFullscreen = useCallback(async () => {
    const doc = document as FullscreenDocument;
    if (!isFullscreenActive(doc)) {
      setIsBrowserFullscreen(false);
      setIsFocusMode(false);
      return;
    }
    try {
      await callMaybeAsync(doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc));
    } finally {
      setIsBrowserFullscreen(false);
      setIsFocusMode(false);
    }
  }, []);

  const toggleBrowserFullscreen = useCallback(async () => {
    if (isBrowserFullscreen) {
      await exitBrowserFullscreen();
      return;
    }
    await requestBrowserFullscreen();
  }, [exitBrowserFullscreen, isBrowserFullscreen, requestBrowserFullscreen]);

  const value = useMemo<FocusModeContextValue>(
    () => ({
      isFocusMode,
      isBrowserFullscreen,
      setFocusMode,
      toggleFocusMode,
      requestBrowserFullscreen,
      exitBrowserFullscreen,
      toggleBrowserFullscreen,
    }),
    [
      isFocusMode,
      isBrowserFullscreen,
      setFocusMode,
      toggleFocusMode,
      requestBrowserFullscreen,
      exitBrowserFullscreen,
      toggleBrowserFullscreen,
    ]
  );

  return <FocusModeContext.Provider value={value}>{children}</FocusModeContext.Provider>;
}

export function useFocusMode() {
  const ctx = useContext(FocusModeContext);
  if (!ctx) {
    throw new Error("useFocusMode must be used within FocusModeProvider");
  }
  return ctx;
}
