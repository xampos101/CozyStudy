"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Check, Circle, Loader2 } from "lucide-react";
import { useDemo } from "@/lib/demo-context";
import type { TaskStatus, TaskPriority } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

const statusConfig: Record<TaskStatus, { label: string; icon: React.ReactNode; className: string }> = {
  TODO: { label: "To do", icon: <Circle className="size-4" />, className: "text-muted-foreground" },
  IN_PROGRESS: { label: "In progress", icon: <Loader2 className="size-4 animate-spin" />, className: "text-carrot-orange" },
  COMPLETED: { label: "Done", icon: <Check className="size-4" />, className: "text-tea-green-600" },
};

const priorityConfig: Record<TaskPriority, { label: string; className: string }> = {
  LOW: { label: "Low", className: "bg-soft-peach text-rust-brown-800" },
  MEDIUM: { label: "Medium", className: "bg-carrot-orange/20 text-rust-brown-800" },
  HIGH: { label: "High", className: "bg-spicy-orange/30 text-white" },
};

export function TasksPanel() {
  const { tasks, toggleTaskStatus } = useDemo();

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4">
      <h2 className="mb-4 text-lg font-semibold">Tasks</h2>
      <ScrollArea className="flex-1 pr-4">
        <div className="space-y-3">
          {tasks.map((task) => {
            const status = statusConfig[task.status];
            const priority = priorityConfig[task.priority];
            return (
              <Card
                key={task.id}
                className={cn(
                  "cursor-pointer rounded-2xl border-rust-brown-200 transition-cozy hover:border-rust-brown-300",
                  task.status === "COMPLETED" && "opacity-75"
                )}
                onClick={() => toggleTaskStatus(task.id)}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-2 py-3 px-4">
                  <CardTitle className="text-sm font-medium leading-tight">{task.title}</CardTitle>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", priority.className)}>
                    {priority.label}
                  </span>
                </CardHeader>
                {(task.description || task.pomodoro_estimate) && (
                  <CardContent className="py-0 px-4 pb-3 text-sm text-rust-brown-950/80">
                    {task.description && <p>{task.description}</p>}
                    {task.pomodoro_estimate != null && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        ~{task.pomodoro_estimate} pomodoros
                      </p>
                    )}
                  </CardContent>
                )}
                <div className="flex items-center gap-2 px-4 pb-3">
                  <span className={cn("flex items-center gap-1 text-xs", status.className)}>
                    {status.icon}
                    {status.label}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
