"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast";
import { Check, Circle, Loader2, Pencil, Trash2 } from "lucide-react";
import { useDemo, useIsDemoMode } from "@/lib/demo-context";
import {
  listTodos,
  createTodo,
  toggleTodo,
  updateTodo,
  deleteTodo,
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

function priorityToNumber(priority: TaskPriority): number {
  if (priority === "HIGH") return 2;
  if (priority === "MEDIUM") return 1;
  return 0;
}

interface TasksPanelProps {
  readonly roomId?: string;
}

export function TasksPanel({ roomId }: Readonly<TasksPanelProps>) {
  const { tasks: demoTasks, setTasks: setDemoTasks, toggleTaskStatus } = useDemo();
  const isDemoMode = useIsDemoMode();
  const { showToast } = useToast();
  const [todos, setTodos] = useState<TodoPublic[]>([]);
  const [loading, setLoading] = useState(!isDemoMode);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState(0);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [deleteTaskId, setDeleteTaskId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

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

  function openEdit(task: (typeof displayTasks)[number]) {
    const title = task.title;
    const description =
      "description" in task && typeof task.description === "string" ? task.description : "";
    const priority = isDemoMode
      ? priorityToNumber((task as { priority: TaskPriority }).priority)
      : (task as TodoPublic).priority;
    setEditingTaskId(task.id);
    setEditTitle(title);
    setEditDescription(description);
    setEditPriority(priority);
  }

  async function handleSaveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingTaskId || !editTitle.trim()) return;
    setEditSubmitting(true);
    try {
      if (isDemoMode) {
        setDemoTasks((prev) =>
          prev.map((task) =>
            task.id === editingTaskId
              ? (() => {
                  const nextPriority: TaskPriority =
                    editPriority >= 2 ? "HIGH" : editPriority >= 1 ? "MEDIUM" : "LOW";
                  return {
                    ...task,
                    title: editTitle.trim(),
                    description: editDescription.trim() || null,
                    priority: nextPriority,
                  };
                })()
              : task
          )
        );
      } else {
        const updated = await updateTodo(editingTaskId, {
          title: editTitle.trim(),
          description: editDescription.trim() || null,
          priority: editPriority,
        });
        setTodos((prev) => prev.map((task) => (task.id === editingTaskId ? updated : task)));
      }
      showToast("Task updated.", "success");
      setEditingTaskId(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to update task.", "error");
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleDeleteTask() {
    if (!deleteTaskId) return;
    setDeleteSubmitting(true);
    try {
      if (isDemoMode) {
        setDemoTasks((prev) => prev.filter((task) => task.id !== deleteTaskId));
      } else {
        await deleteTodo(deleteTaskId);
        setTodos((prev) => prev.filter((task) => task.id !== deleteTaskId));
      }
      showToast("Task deleted.", "success");
      setDeleteTaskId(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to delete task.", "error");
    } finally {
      setDeleteSubmitting(false);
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
                >
                  <CardHeader className="flex flex-row items-start justify-between gap-2 py-3 px-4">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0"
                        aria-label={`Toggle ${task.title}`}
                        onClick={() => void handleToggle(task.id)}
                      >
                        {status.icon}
                      </Button>
                      <CardTitle className="truncate text-sm font-medium leading-tight">
                        {task.title}
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium",
                          priority.className
                        )}
                      >
                        {priority.label}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        aria-label={`Edit ${task.title}`}
                        onClick={() => openEdit(task)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive hover:text-destructive"
                        aria-label={`Delete ${task.title}`}
                        onClick={() => setDeleteTaskId(task.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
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
                      {status.label}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </ScrollArea>
      )}
      <Dialog open={editingTaskId !== null} onOpenChange={(open) => !open && setEditingTaskId(null)}>
        <DialogContent className="max-w-sm p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Edit task</DialogTitle>
            <DialogDescription>Update title, description, and priority.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-3" onSubmit={handleSaveEdit}>
            <Input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Task title"
              required
            />
            <textarea
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              rows={3}
              placeholder="Description (optional)"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            />
            <div>
              <label htmlFor="edit-task-priority" className="text-sm text-muted-foreground">
                Priority
              </label>
              <select
                id="edit-task-priority"
                value={editPriority}
                onChange={(e) => setEditPriority(Number.parseInt(e.target.value, 10) || 0)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                <option value={0}>Low</option>
                <option value={1}>Medium</option>
                <option value={2}>High</option>
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingTaskId(null)} disabled={editSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={editSubmitting || !editTitle.trim()}>
                {editSubmitting ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmationDialog
        open={deleteTaskId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTaskId(null);
        }}
        title="Delete task"
        description="Are you sure you want to delete this task?"
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={handleDeleteTask}
      />
    </div>
  );
}
