"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PomodoroRing } from "./pomodoro-ring";

const WORK_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

const PHASE_TO_SECONDS: Record<string, number> = {
  pomodoro: WORK_SECONDS,
  short_break: BREAK_SECONDS,
  long_break: 15 * 60,
};

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export interface SyncedPomodoro {
  duration_minutes: number;
  started_at: string;
  session_type: string;
  user_id: string;
}

interface PomodoroTimerProps {
  onPomodoroStart?: (payload: {
    duration_minutes: number;
    started_at: string;
    session_type: "pomodoro" | "short_break" | "long_break";
  }) => void;
  onPomodoroReset?: () => void;
  onPomodoroPause?: () => void;
  syncedPomodoro?: SyncedPomodoro | null;
  pomodoroResetSignal?: number;
  pomodoroPauseSignal?: number;
}

export function PomodoroTimer({
  onPomodoroStart,
  onPomodoroReset,
  onPomodoroPause,
  syncedPomodoro,
  pomodoroResetSignal = 0,
  pomodoroPauseSignal = 0,
}: PomodoroTimerProps = {}) {
  const [phase, setPhase] = useState<"work" | "break">("work");
  const [secondsRemaining, setSecondsRemaining] = useState(WORK_SECONDS);
  const [isRunning, setIsRunning] = useState(false);
  const lastSyncedRef = useRef<string | null>(null);

  const totalSeconds = phase === "work" ? WORK_SECONDS : BREAK_SECONDS;
  const progress =
    totalSeconds > 0
      ? ((totalSeconds - secondsRemaining) / totalSeconds) * 100
      : 0;

  useEffect(() => {
    if (pomodoroResetSignal > 0) {
      setIsRunning(false);
      setPhase("work");
      setSecondsRemaining(WORK_SECONDS);
      lastSyncedRef.current = null;
    }
  }, [pomodoroResetSignal]);

  useEffect(() => {
    if (pomodoroPauseSignal > 0) {
      setIsRunning(false);
    }
  }, [pomodoroPauseSignal]);

  useEffect(() => {
    if (!syncedPomodoro) return;
    const key = `${syncedPomodoro.started_at}-${syncedPomodoro.session_type}`;
    if (lastSyncedRef.current === key) return;
    lastSyncedRef.current = key;

    const totalSec =
      (PHASE_TO_SECONDS[syncedPomodoro.session_type] ??
        syncedPomodoro.duration_minutes * 60) || WORK_SECONDS;
    const started = new Date(syncedPomodoro.started_at).getTime();
    const elapsed = Math.floor((Date.now() - started) / 1000);
    const remaining = Math.max(0, totalSec - elapsed);

    setPhase(
      syncedPomodoro.session_type === "pomodoro" ? "work" : "break"
    );
    setSecondsRemaining(remaining);
    setIsRunning(remaining > 0);
  }, [syncedPomodoro]);

  const reset = useCallback(() => {
    setIsRunning(false);
    setPhase("work");
    setSecondsRemaining(WORK_SECONDS);
    lastSyncedRef.current = null;
    onPomodoroReset?.();
  }, [onPomodoroReset]);

  useEffect(() => {
    if (!isRunning || secondsRemaining <= 0) return;
    const id = setInterval(() => setSecondsRemaining((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [isRunning, secondsRemaining]);

  useEffect(() => {
    if (secondsRemaining > 0) return;
    setIsRunning(false);
    setPhase((p) => (p === "work" ? "break" : "work"));
    setSecondsRemaining(phase === "work" ? BREAK_SECONDS : WORK_SECONDS);
  }, [secondsRemaining, phase]);

  function handleStart() {
    const nextRunning = !isRunning;
    setIsRunning(nextRunning);
    if (!nextRunning) {
      onPomodoroPause?.();
    } else if (onPomodoroStart) {
      const sessionType: "pomodoro" | "short_break" | "long_break" =
        phase === "work" ? "pomodoro" : "short_break";
      const duration =
        phase === "work" ? 25 : PHASE_TO_SECONDS.short_break / 60;
      onPomodoroStart({
        duration_minutes: duration,
        started_at: new Date().toISOString(),
        session_type: sessionType,
      });
    }
  }

  return (
    <Card className="rounded-3xl shadow-xl border-white/20 text-rust-brown-950 w-full max-w-md">
      <CardContent className="p-8 flex flex-col items-center gap-6">
        <div className="relative flex items-center justify-center">
          <PomodoroRing
            value={progress}
            size={260}
            strokeWidth={14}
            className={phase === "work" ? "text-tea-green" : "text-spicy-orange"}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
            <span className="text-sm font-medium text-rust-brown-950/80">
              {phase === "work" ? "Focus" : "Break"}
            </span>
            <span className="text-4xl font-semibold tabular-nums text-rust-brown-950">
              {formatTime(secondsRemaining)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="lg"
            onClick={handleStart}
            className="rounded-2xl bg-rust-brown-600 hover:bg-rust-brown-700"
          >
            {isRunning ? (
              <>
                <Pause className="size-4" />
                Pause
              </>
            ) : (
              <>
                <Play className="size-4" />
                Start
              </>
            )}
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={reset}
            className="rounded-2xl border-rust-brown-300 text-rust-brown-950"
          >
            <RotateCcw className="size-4" />
            Reset
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
