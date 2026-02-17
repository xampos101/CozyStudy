"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Play, Pause, RotateCcw, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PomodoroRing } from "./pomodoro-ring";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const WORK_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;
const LONG_BREAK_SECONDS = 10 * 60;
const DEFAULT_TIMER_NUMBER_COLOR = "#111111";
const TIMER_NUMBER_COLOR_STORAGE_KEY = "cozystudy.timer.numberColor";

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  const normalized = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-f]{6}$/.test(normalized)) {
    return normalized;
  }
  return null;
}

export interface SyncedPomodoro {
  duration_minutes: number;
  started_at: string;
  session_type: string;
  user_id: string;
}

type SessionMode = "pomodoro" | "short_break" | "long_break";

interface TimerSettingsPayload {
  pomodoroMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}

interface PomodoroTimerProps {
  onPomodoroStart?: (payload: {
    duration_minutes: number;
    started_at: string;
    session_type: SessionMode;
  }) => void;
  onPomodoroReset?: () => void;
  onPomodoroPause?: () => void;
  syncedPomodoro?: SyncedPomodoro | null;
  pomodoroResetSignal?: number;
  pomodoroPauseSignal?: number;
  workSeconds?: number;
  breakSeconds?: number;
  longBreakSeconds?: number;
  canEditSettings?: boolean;
  onSaveSettings?: (
    settings: TimerSettingsPayload
  ) => Promise<void> | void;
  onPhaseChange?: (phase: "work" | "break") => void;
  isFocusFullscreen?: boolean;
}

const FOCUS_TIMER_STYLES = {
  sectionClass: "w-full max-w-[560px] p-1 text-white sm:p-2",
  contentWrapClass: "mx-auto flex w-full max-w-md flex-col items-center gap-5 sm:gap-6",
  tabsContainerClass: "inline-flex rounded-full border border-white/50 bg-white/10 p-1",
  modeLabelClass: "text-[11px] font-semibold uppercase tracking-[0.22em] text-white/80",
  timeTextClass: "text-8xl font-semibold tabular-nums leading-none text-white sm:text-9xl",
  controlsRowClass: "flex items-center gap-2.5 sm:gap-3",
  startButtonClass:
    "min-w-32 rounded-full bg-white px-7 text-xl font-semibold text-slate-950 hover:bg-white/95",
  secondaryButtonClass: "rounded-full border-white/40 bg-white/10 px-4 text-white hover:bg-white/20",
  activeModeClass: "bg-white text-slate-950 shadow-sm",
  inactiveModeClass: "text-white/90 hover:bg-white/15",
  timerContentClass: "relative flex flex-col items-center justify-center gap-1",
  modeAccents: {
    pomodoro: "text-white",
    short_break: "text-sky-100",
    long_break: "text-amber-100",
  } as Record<SessionMode, string>,
};

const DEFAULT_TIMER_STYLES = {
  sectionClass:
    "w-full max-w-xl rounded-[30px] border border-white/35 bg-white/58 p-4 text-rust-brown-950 shadow-2xl backdrop-blur-sm sm:p-8",
  contentWrapClass: "mx-auto flex w-full max-w-sm flex-col items-center gap-6",
  tabsContainerClass:
    "inline-flex rounded-full border border-white/60 bg-white/70 p-1 shadow-sm",
  modeLabelClass: "text-xs font-semibold uppercase tracking-[0.24em] text-rust-brown-900/70",
  timeTextClass: "text-6xl font-semibold tabular-nums leading-none text-rust-brown-950",
  controlsRowClass: "flex items-center gap-2 sm:gap-3",
  startButtonClass: "min-w-28 rounded-full bg-rust-brown-600 px-6 hover:bg-rust-brown-700",
  secondaryButtonClass:
    "rounded-full border-rust-brown-300 bg-white/60 px-4 text-rust-brown-950",
  activeModeClass: "bg-rust-brown-600 text-white shadow",
  inactiveModeClass: "text-rust-brown-800 hover:bg-rust-brown-100/70",
  timerContentClass: "absolute inset-0 flex flex-col items-center justify-center gap-1",
  modeAccents: {
    pomodoro: "text-rust-brown-500",
    short_break: "text-tea-green-700",
    long_break: "text-spicy-orange-600",
  } as Record<SessionMode, string>,
};

export function PomodoroTimer({
  onPomodoroStart,
  onPomodoroReset,
  onPomodoroPause,
  syncedPomodoro,
  pomodoroResetSignal = 0,
  pomodoroPauseSignal = 0,
  workSeconds = WORK_SECONDS,
  breakSeconds = BREAK_SECONDS,
  longBreakSeconds = LONG_BREAK_SECONDS,
  canEditSettings = false,
  onSaveSettings,
  onPhaseChange,
  isFocusFullscreen = false,
}: PomodoroTimerProps = {}) {
  const [mode, setMode] = useState<SessionMode>("pomodoro");
  const [secondsRemaining, setSecondsRemaining] = useState(workSeconds);
  const [isRunning, setIsRunning] = useState(false);
  const [hasStartedCurrentSession, setHasStartedCurrentSession] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [draftPomodoroMinutes, setDraftPomodoroMinutes] = useState(
    Math.max(1, Math.round(workSeconds / 60))
  );
  const [draftShortBreakMinutes, setDraftShortBreakMinutes] = useState(
    Math.max(1, Math.round(breakSeconds / 60))
  );
  const [draftLongBreakMinutes, setDraftLongBreakMinutes] = useState(
    Math.max(1, Math.round(longBreakSeconds / 60))
  );
  const [timerNumberColor, setTimerNumberColor] = useState(DEFAULT_TIMER_NUMBER_COLOR);
  const [draftTimerNumberColor, setDraftTimerNumberColor] = useState(DEFAULT_TIMER_NUMBER_COLOR);
  const lastSyncedRef = useRef<string | null>(null);
  const [customDurations, setCustomDurations] = useState({
    pomodoro: workSeconds,
    short_break: breakSeconds,
    long_break: longBreakSeconds,
  });

  useEffect(() => {
    setCustomDurations({
      pomodoro: workSeconds,
      short_break: breakSeconds,
      long_break: longBreakSeconds,
    });
    setDraftPomodoroMinutes(Math.max(1, Math.round(workSeconds / 60)));
    setDraftShortBreakMinutes(Math.max(1, Math.round(breakSeconds / 60)));
    setDraftLongBreakMinutes(Math.max(1, Math.round(longBreakSeconds / 60)));
  }, [workSeconds, breakSeconds, longBreakSeconds]);

  useEffect(() => {
    if (globalThis.window === undefined) return;
    const stored = globalThis.localStorage.getItem(TIMER_NUMBER_COLOR_STORAGE_KEY);
    if (!stored) return;
    const normalized = normalizeHexColor(stored);
    if (!normalized) return;
    setTimerNumberColor(normalized);
    setDraftTimerNumberColor(normalized);
  }, []);

  useEffect(() => {
    if (globalThis.window === undefined) return;
    globalThis.localStorage.setItem(TIMER_NUMBER_COLOR_STORAGE_KEY, timerNumberColor);
  }, [timerNumberColor]);

  const modeToSeconds = useMemo<Record<SessionMode, number>>(
    () => customDurations,
    [customDurations]
  );
  const totalSeconds = modeToSeconds[mode];
  const progress =
    totalSeconds > 0
      ? ((totalSeconds - secondsRemaining) / totalSeconds) * 100
      : 0;
  const phase: "work" | "break" = mode === "pomodoro" ? "work" : "break";
  const styles = isFocusFullscreen ? FOCUS_TIMER_STYLES : DEFAULT_TIMER_STYLES;
  const modeMeta: Record<
    SessionMode,
    { label: string; timerLabel: string; accentClassName: string }
  > = {
    pomodoro: {
      label: "Pomodoro",
      timerLabel: "Focus",
      accentClassName: styles.modeAccents.pomodoro,
    },
    short_break: {
      label: "Short Break",
      timerLabel: "Short Break",
      accentClassName: styles.modeAccents.short_break,
    },
    long_break: {
      label: "Long Break",
      timerLabel: "Long Break",
      accentClassName: styles.modeAccents.long_break,
    },
  };

  useEffect(() => {
    if (pomodoroResetSignal > 0) {
      queueMicrotask(() => {
        setIsRunning(false);
        setMode("pomodoro");
        setSecondsRemaining(modeToSeconds.pomodoro);
        lastSyncedRef.current = null;
        setHasStartedCurrentSession(false);
      });
    }
  }, [pomodoroResetSignal, modeToSeconds.pomodoro]);

  useEffect(() => {
    if (pomodoroPauseSignal > 0) {
      queueMicrotask(() => setIsRunning(false));
    }
  }, [pomodoroPauseSignal]);

  useEffect(() => {
    if (!syncedPomodoro) return;
    const key = `${syncedPomodoro.started_at}-${syncedPomodoro.session_type}`;
    if (lastSyncedRef.current === key) return;
    lastSyncedRef.current = key;

    const syncedMode = (["pomodoro", "short_break", "long_break"].includes(
      syncedPomodoro.session_type
    )
      ? syncedPomodoro.session_type
      : "pomodoro") as SessionMode;
    const totalSec =
      (modeToSeconds[syncedMode] ?? syncedPomodoro.duration_minutes * 60) ||
      modeToSeconds.pomodoro;
    const started = new Date(syncedPomodoro.started_at).getTime();
    const elapsed = Math.floor((Date.now() - started) / 1000);
    const remaining = Math.max(0, totalSec - elapsed);

    queueMicrotask(() => {
      setMode(syncedMode);
      setSecondsRemaining(remaining);
      setIsRunning(remaining > 0);
      setHasStartedCurrentSession(remaining > 0);
    });
  }, [syncedPomodoro, modeToSeconds]);

  const reset = useCallback(() => {
    setIsRunning(false);
    setMode("pomodoro");
    setSecondsRemaining(modeToSeconds.pomodoro);
    lastSyncedRef.current = null;
    setHasStartedCurrentSession(false);
    onPomodoroReset?.();
  }, [modeToSeconds.pomodoro, onPomodoroReset]);

  const handleSelectMode = useCallback(
    (nextMode: SessionMode) => {
      setIsRunning(false);
      setMode(nextMode);
      setSecondsRemaining(modeToSeconds[nextMode]);
      lastSyncedRef.current = null;
      setHasStartedCurrentSession(false);
      onPomodoroPause?.();
    },
    [modeToSeconds, onPomodoroPause]
  );

  useEffect(() => {
    if (!isRunning || secondsRemaining <= 0) return;
    const id = setInterval(() => setSecondsRemaining((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [isRunning, secondsRemaining]);

  useEffect(() => {
    if (secondsRemaining > 0) return;
    queueMicrotask(() => {
      setIsRunning(false);
      const nextMode: SessionMode = mode === "pomodoro" ? "short_break" : "pomodoro";
      setMode(nextMode);
      setSecondsRemaining(modeToSeconds[nextMode]);
    });
  }, [secondsRemaining, mode, modeToSeconds]);

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  const applySettings = useCallback(async () => {
    const nextPomodoro = Math.min(
      180,
      Math.max(1, Number(draftPomodoroMinutes) || 25)
    );
    const nextShortBreak = Math.min(
      60,
      Math.max(1, Number(draftShortBreakMinutes) || 5)
    );
    const nextLongBreak = Math.min(
      90,
      Math.max(1, Number(draftLongBreakMinutes) || 10)
    );

    setSettingsSaving(true);
    setSettingsError(null);
    try {
      let nextModeSeconds = nextPomodoro * 60;
      if (mode === "short_break") {
        nextModeSeconds = nextShortBreak * 60;
      } else if (mode === "long_break") {
        nextModeSeconds = nextLongBreak * 60;
      }
      setCustomDurations({
        pomodoro: nextPomodoro * 60,
        short_break: nextShortBreak * 60,
        long_break: nextLongBreak * 60,
      });
      setSecondsRemaining(nextModeSeconds);
      setIsRunning(false);
      onPomodoroPause?.();

      await onSaveSettings?.({
        pomodoroMinutes: nextPomodoro,
        shortBreakMinutes: nextShortBreak,
        longBreakMinutes: nextLongBreak,
      });
      const nextColor = normalizeHexColor(draftTimerNumberColor) ?? DEFAULT_TIMER_NUMBER_COLOR;
      setTimerNumberColor(nextColor);
      setDraftTimerNumberColor(nextColor);
      setShowSettings(false);
    } catch (error) {
      setSettingsError(
        error instanceof Error ? error.message : "Failed to save timer settings."
      );
    } finally {
      setSettingsSaving(false);
    }
  }, [
    draftPomodoroMinutes,
    draftShortBreakMinutes,
    draftLongBreakMinutes,
    draftTimerNumberColor,
    mode,
    onPomodoroPause,
    onSaveSettings,
  ]);

  function handleStart() {
    const nextRunning = !isRunning;
    setIsRunning(nextRunning);
    if (!nextRunning) {
      onPomodoroPause?.();
    } else if (onPomodoroStart) {
      const sessionType: SessionMode = mode;
      const duration = Math.max(1, Math.round(modeToSeconds[mode] / 60));
      const totalModeSeconds = modeToSeconds[mode];
      const elapsedSeconds = Math.max(0, totalModeSeconds - secondsRemaining);
      const resumedStartedAt = new Date(Date.now() - elapsedSeconds * 1000).toISOString();
      onPomodoroStart({
        duration_minutes: duration,
        started_at: resumedStartedAt,
        session_type: sessionType,
      });
      setHasStartedCurrentSession(true);
    }
  }

  const getModeButtonClass = (isActive: boolean) =>
    isActive ? styles.activeModeClass : styles.inactiveModeClass;
  const tabsVisibilityClass =
    isFocusFullscreen && isRunning
      ? "translate-y-[-8px] opacity-0 pointer-events-none group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto"
      : "translate-y-0 opacity-100";
  const controlsVisibilityClass =
    isFocusFullscreen && isRunning
      ? "translate-y-3 opacity-0 pointer-events-none group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto"
      : "translate-y-0 opacity-100";

  return (
    <section className={`${styles.sectionClass} ${isFocusFullscreen ? "group" : ""}`}>
      <div className={styles.contentWrapClass}>
        <div
          className={`${styles.tabsContainerClass} transition-all duration-300 ${tabsVisibilityClass}`}
        >
          {(["pomodoro", "short_break", "long_break"] as SessionMode[]).map((item) => {
            const isActive = mode === item;
            return (
              <button
                key={item}
                type="button"
                className={`rounded-full px-4 py-2 text-sm font-semibold transition sm:px-5 ${getModeButtonClass(
                  isActive
                )}`}
                onClick={() => handleSelectMode(item)}
                aria-pressed={isActive}
              >
                {modeMeta[item].label}
              </button>
            );
          })}
        </div>

        <div className="relative flex items-center justify-center py-1">
          {!isFocusFullscreen && (
            <PomodoroRing
              value={progress}
              size={290}
              strokeWidth={12}
              className={modeMeta[mode].accentClassName}
            />
          )}
          <div
            className={styles.timerContentClass}
          >
            <span className={styles.modeLabelClass}>
              {modeMeta[mode].timerLabel}
            </span>
            <span className={styles.timeTextClass}>
              <span style={{ color: timerNumberColor }}>{formatTime(secondsRemaining)}</span>
            </span>
          </div>
        </div>

        <div
          className={`${styles.controlsRowClass} transition-all duration-300 ${controlsVisibilityClass}`}
        >
          <Button
            variant="default"
            size="lg"
            onClick={handleStart}
            className={styles.startButtonClass}
          >
            {isRunning ? (
              <>
                <Pause className="size-4" />
                Pause
              </>
            ) : (
              <>
                <Play className="size-4" />
                {hasStartedCurrentSession ? "Resume" : "Start"}
              </>
            )}
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={reset}
            className={styles.secondaryButtonClass}
          >
            <RotateCcw className="size-5" />
          </Button>
          {canEditSettings && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className={styles.secondaryButtonClass}
              onClick={() => {
                setSettingsError(null);
                setShowSettings(true);
              }}
              aria-label="Open timer settings"
            >
              <Settings className="size-5" />
            </Button>
          )}
        </div>
      </div>
      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="max-w-xl rounded-3xl border border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 shadow-2xl">
          <DialogHeader>
            <div>
              <DialogTitle className="text-xl text-rust-brown-950">
                Pomodoro settings
              </DialogTitle>
              <DialogDescription className="text-rust-brown-800/80">
                Customize timer durations for this room.
              </DialogDescription>
            </div>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="timer-pomodoro" className="text-rust-brown-900">
                Pomodoro
              </Label>
              <Input
                id="timer-pomodoro"
                type="number"
                min={1}
                max={180}
                value={draftPomodoroMinutes}
                onChange={(event) =>
                  setDraftPomodoroMinutes(
                    Math.min(180, Math.max(1, Number(event.target.value) || 25))
                  )
                }
                className="mt-2 border-rust-brown-200 bg-white text-rust-brown-950"
              />
              <p className="mt-1 text-xs text-rust-brown-700/80">minutes</p>
            </div>
            <div>
              <Label htmlFor="timer-short-break" className="text-rust-brown-900">
                Short Break
              </Label>
              <Input
                id="timer-short-break"
                type="number"
                min={1}
                max={60}
                value={draftShortBreakMinutes}
                onChange={(event) =>
                  setDraftShortBreakMinutes(
                    Math.min(60, Math.max(1, Number(event.target.value) || 5))
                  )
                }
                className="mt-2 border-rust-brown-200 bg-white text-rust-brown-950"
              />
              <p className="mt-1 text-xs text-rust-brown-700/80">minutes</p>
            </div>
            <div>
              <Label htmlFor="timer-long-break" className="text-rust-brown-900">
                Long Break
              </Label>
              <Input
                id="timer-long-break"
                type="number"
                min={1}
                max={90}
                value={draftLongBreakMinutes}
                onChange={(event) =>
                  setDraftLongBreakMinutes(
                    Math.min(90, Math.max(1, Number(event.target.value) || 10))
                  )
                }
                className="mt-2 border-rust-brown-200 bg-white text-rust-brown-950"
              />
              <p className="mt-1 text-xs text-rust-brown-700/80">minutes</p>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="timer-number-color" className="text-rust-brown-900">
              Timer number color
            </Label>
            <div className="flex items-center gap-3">
              <Input
                id="timer-number-color"
                type="color"
                value={normalizeHexColor(draftTimerNumberColor) ?? DEFAULT_TIMER_NUMBER_COLOR}
                onChange={(event) => setDraftTimerNumberColor(event.target.value)}
                className="h-10 w-16 cursor-pointer rounded-lg border-rust-brown-200 bg-white p-1"
              />
              <Input
                value={draftTimerNumberColor}
                onChange={(event) => setDraftTimerNumberColor(event.target.value)}
                placeholder="#111111"
                className="h-10 max-w-[160px] border-rust-brown-200 bg-white text-rust-brown-950"
              />
            </div>
            <p className="text-xs text-rust-brown-700/80">
              Applies to your timer view only.
            </p>
          </div>
          {settingsError && (
            <p className="text-sm text-destructive">{settingsError}</p>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full border-rust-brown-300 bg-white text-rust-brown-900 hover:bg-rust-brown-100"
              onClick={() => {
                setDraftPomodoroMinutes(25);
                setDraftShortBreakMinutes(5);
                setDraftLongBreakMinutes(10);
                setDraftTimerNumberColor(DEFAULT_TIMER_NUMBER_COLOR);
              }}
              disabled={settingsSaving}
            >
              Reset all
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                className="rounded-full bg-rust-brown-100 text-rust-brown-900 hover:bg-rust-brown-200"
                onClick={() => setShowSettings(false)}
                disabled={settingsSaving}
              >
                Close
              </Button>
              <Button
                type="button"
                className="rounded-full bg-rust-brown-700 px-5 text-white hover:bg-rust-brown-800"
                onClick={() => void applySettings()}
                disabled={settingsSaving}
              >
                {settingsSaving ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
