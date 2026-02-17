"use client";

import { cn } from "@/lib/utils";

interface PomodoroRingProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export function PomodoroRing({
  value,
  size = 240,
  strokeWidth = 12,
  className,
}: Readonly<PomodoroRingProps>) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, Math.max(0, value)) / 100);

  return (
    <svg
      width={size}
      height={size}
      className={cn("transform -rotate-90", className)}
      aria-hidden
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-rust-brown-200"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-1000 ease-linear"
      />
    </svg>
  );
}
