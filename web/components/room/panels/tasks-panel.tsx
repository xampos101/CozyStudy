"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Circle, Loader2 } from "lucide-react";
import { useDemo, useIsDemoMode } from "@/lib/demo-context";
import {
  listTodos,
  createTodo,
  toggleTodo,
  type TodoPublic,
} from "@/lib/api";
import type { TaskStatus, TaskPriority } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

const statusConfig: Record<TaskStatus, { label: string; icon: React.ReactNode; className: string }> = {
  TODO: { label: "To do", icon: <Circle className="size-4" />, className: "text-muted-foreground" },
  IN_PROGRESS: {
    label: "In progress",
    icon: <Loader2 className="size-4 animate-spin" />,
    className: "text-carrot-orange",
  },
  COMPLETED: { label: "Done", icon: <Check className="size-4" />, className: "text-tea-green-600" },
};

const priorityConfig: Record<TaskPriority, { label: string; className: string }> = {
  LOW: { label: "Low", className: "bg-soft-peach text-rust-brown-800" },
  MEDIUM: {
    label: "Medium",
    className: "bg-carrot-orange/20 text-rust-brown-800",
  },
  HIGH: { label: "High", className: "bg-spicy-orange/30 text-white" },
};

function todoToStatus(isCompleted: boolean): TaskStatus {
  return isCompleted ? "COMPLETED" : "TODO";
}

function priorityToKey(p: number): TaskPriority {
  if (p >= 2) return "HIGH";
  if (p >= 1) return "MEDIUM";
  return "LOW";
}

interface TasksPanelProps {
  readonly roomId?: string;
}

export function TasksPanel({ roomId }: Readonly<TasksPanelProps>) {
  const { tasks: demoTasks, toggleTaskStatus } = useDemo();
  const isDemoMode = useIsDemoMode();
  const [todos, setTodos] = useState<TodoPublic[]>([]);
  const [loading, setLoading] = useState(!isDemoMode);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const fetchTodos = useCallback(async () => {
    try {
      const list = await listTodos(roomId ?? null);
      setTodos(list);
    } catch {
      setTodos([]);
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      return;
    }
    fetchTodos();
  }, [isDemoMode, fetchTodos]);

  const displayTasks = isDemoMode ? demoTasks : todos;

  async function handleToggle(id: string) {
    if (isDemoMode) {
      toggleTaskStatus(id);
      return;
    }
    try {
      const updated = await toggleTodo(id);
      setTodos((prev) =>
        prev.map((t) => (t.id === id ? updated : t))
      );
    } catch {
      // ignore
    }
  }

  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newTitle.trim() || isDemoMode) return;
    setAdding(true);
    try {
      const todo = await createTodo({
        title: newTitle.trim(),
        room_id: roomId ?? null,
      });
      setTodos((prev) => [todo, ...prev]);
      setNewTitle("");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4">
      <h2 className="mb-4 text-lg font-semibold">Tasks</h2>
      {!isDemoMode && (
        <form onSubmit={handleAdd} className="mb-4 flex gap-2">
          <Input
            placeholder="New task"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-xl flex-1"
          />
          <Button type="submit" disabled={adding} size="sm" className="rounded-xl">
            {adding ? <Loader2 className="size-4 animate-spin" /> : "Add"}
          </Button>
        </form>
      )}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <ScrollArea className="flex-1 pr-4">
          <div className="space-y-3">
            {displayTasks.map((task) => {
              const taskStatus: TaskStatus = isDemoMode
                ? (task as { status: TaskStatus }).status
                : todoToStatus((task as TodoPublic).is_completed);
              const taskPriority: TaskPriority = isDemoMode
                ? (task as { priority: TaskPriority }).priority
                : priorityToKey((task as TodoPublic).priority);
              const status = statusConfig[taskStatus];
              const priority = priorityConfig[taskPriority];
              const isCompleted = isDemoMode
                ? (task as { status: TaskStatus }).status === "COMPLETED"
                : (task as TodoPublic).is_completed;
              return (
                <Card
                  key={task.id}
                  className={cn(
                    "cursor-pointer rounded-2xl border-rust-brown-200 transition-cozy hover:border-rust-brown-300",
                    isCompleted && "opacity-75"
                  )}
                  onClick={() => handleToggle(task.id)}
                >
                  <CardHeader className="flex flex-row items-start justify-between gap-2 py-3 px-4">
                    <CardTitle className="text-sm font-medium leading-tight">
                      {task.title}
                    </CardTitle>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        priority.className
                      )}
                    >
                      {priority.label}
                    </span>
                  </CardHeader>
                  {"description" in task && task.description && (
                    <CardContent className="py-0 px-4 pb-3 text-sm text-rust-brown-950/80">
                      <p>{task.description}</p>
                    </CardContent>
                  )}
                  <div className="flex items-center gap-2 px-4 pb-3">
                    <span
                      className={cn("flex items-center gap-1 text-xs", status.className)}
                    >
                      {status.icon}
                      {status.label}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
