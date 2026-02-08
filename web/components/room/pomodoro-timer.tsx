"use client";

import { useState, useEffect, useCallback } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PomodoroRing } from "./pomodoro-ring";
import { cn } from "@/lib/utils";

const WORK_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function PomodoroTimer() {
  const [phase, setPhase] = useState<"work" | "break">("work");
  const [secondsRemaining, setSecondsRemaining] = useState(WORK_SECONDS);
  const [isRunning, setIsRunning] = useState(false);

  const totalSeconds = phase === "work" ? WORK_SECONDS : BREAK_SECONDS;
  const progress = totalSeconds > 0 ? ((totalSeconds - secondsRemaining) / totalSeconds) * 100 : 0;

  const reset = useCallback(() => {
    setIsRunning(false);
    setPhase("work");
    setSecondsRemaining(WORK_SECONDS);
  }, []);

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
            onClick={() => setIsRunning((r) => !r)}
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
