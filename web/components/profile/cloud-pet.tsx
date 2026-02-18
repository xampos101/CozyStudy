"use client";

import { Cloud } from "lucide-react";

interface CloudPetProps {
  stage: string;
  currentStreak: number;
  totalCompletedPomodoros: number;
}

function getPetConfig(stage: string): { label: string; iconSize: string; boxSize: string } {
  switch (stage) {
    case "tiny_cloud":
      return { label: "Tiny cloud", iconSize: "size-10", boxSize: "size-14" };
    case "small_cloud":
      return { label: "Small cloud", iconSize: "size-14", boxSize: "size-20" };
    case "medium_cloud":
      return { label: "Medium cloud", iconSize: "size-20", boxSize: "size-28" };
    case "big_cloud":
      return { label: "Big cloud", iconSize: "size-24", boxSize: "size-32" };
    case "seed":
    default:
      return { label: "Cloud seed", iconSize: "size-8", boxSize: "size-12" };
  }
}

export function CloudPet({
  stage,
  currentStreak,
  totalCompletedPomodoros,
}: Readonly<CloudPetProps>) {
  const config = getPetConfig(stage);
  return (
    <div className="rounded-2xl border border-rust-brown-100 bg-soft-peach-30 p-4">
      <p className="text-sm font-medium text-muted-foreground">Cloud pet</p>
      <div className="mt-3 flex items-center gap-4">
        <div
          className={`flex ${config.boxSize} items-center justify-center rounded-full bg-sky-100/80 transition-all duration-500`}
          title={config.label}
        >
          <Cloud className={`${config.iconSize} text-sky-600`} />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">{config.label}</p>
          <p className="text-xs text-muted-foreground">
            Current streak: {currentStreak} day{currentStreak === 1 ? "" : "s"}
          </p>
          <p className="text-xs text-muted-foreground">
            Completed pomodoros: {totalCompletedPomodoros}
          </p>
        </div>
      </div>
    </div>
  );
}
