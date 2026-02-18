"use client";

import { Share2, Users, Trash2, ChevronDown, Crosshair } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast";
import { useDemo } from "@/lib/demo-context";
import { deleteRoom } from "@/lib/api";

interface RoomHeaderProps {
  roomName: string;
  onlineCount?: number;
  isConnected?: boolean;
  roomId?: string;
  roomCode?: string;
  isOwner?: boolean;
  onRoomUpdated?: () => void | Promise<void>;
  isFocusMode?: boolean;
  onEnterFocusMode?: () => void;
}

export function RoomHeader({
  roomName,
  onlineCount: onlineCountProp,
  isConnected,
  roomId,
  roomCode,
  isOwner,
  onRoomUpdated,
  isFocusMode = false,
  onEnterFocusMode,
}: Readonly<RoomHeaderProps>) {
  const router = useRouter();
  const { rooms, isDemoMode } = useDemo();
  const [shareCopied, setShareCopied] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const { showToast } = useToast();
  const currentRoom = rooms[0];
  const participantCount =
    onlineCountProp ?? currentRoom?.participants.length ?? 0;

  async function handleShare() {
    if (!roomId || isDemoMode) return;
    const origin = globalThis.window?.location.origin ?? "";
    const joinSuffix = roomCode ? `?code=${roomCode}` : "";
    const url = `${origin}/room/${roomId}${joinSuffix}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // fallback: open in new tab or show url
    }
  }

  async function handleDelete() {
    if (!roomId || !isOwner || isDemoMode) return;
    setDeleteSubmitting(true);
    try {
      await deleteRoom(roomId);
      showToast("Room deleted successfully.", "success");
      router.push("/rooms");
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to delete room";
      showToast(message, "error");
    } finally {
      setDeleteSubmitting(false);
      setShowDeleteConfirm(false);
    }
  }

  return (
    <header
      className={`fixed left-0 right-0 z-40 px-4 pt-2 ${
        isFocusMode ? "top-3" : "top-24"
      }`}
    >
      <div className="glass-strong flex flex-col gap-2 rounded-2xl border-white/30 px-4 py-3 shadow-xl">
        <div className="flex items-center gap-3">
          <h1 className="truncate text-lg font-semibold text-rust-brown-950">{roomName}</h1>
          {isDemoMode && (
            <span className="rounded-full bg-tea-green px-2 py-0.5 text-xs font-medium text-rust-brown-900">
              Demo
            </span>
          )}
          {participantCount > 0 && (
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-rust-brown-800 ${
                isConnected ? "bg-tea-green/60" : "bg-soft-peach"
              }`}
            >
              <Users className="size-3" />
              {participantCount} online
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="rounded-2xl border-rust-brown-200 bg-white/70"
            onClick={onEnterFocusMode}
          >
            <Crosshair className="size-4" />
            {isFocusMode ? "Exit focus" : "Focus"}
          </Button>
          {roomId && !isDemoMode && (
            <Button
              size="sm"
              variant={shareCopied ? "secondary" : "default"}
              className="rounded-2xl bg-primary hover:bg-rust-brown-600 text-white"
              onClick={handleShare}
            >
              <Share2 className="size-4" />
              {shareCopied ? "Copied!" : "Share"}
            </Button>
          )}
          {isOwner && roomId && !isDemoMode && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-2xl border-rust-brown-200"
                >
                  <Trash2 className="size-4" />
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  className="cursor-pointer text-destructive focus:text-destructive"
                  onClick={() => setShowDeleteConfirm(true)}
                >
                  <Trash2 className="size-4" />
                  Delete room
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <ConfirmationDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Delete room"
        description="Are you sure you want to delete this room? This action cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={handleDelete}
      />
    </header>
  );
}
