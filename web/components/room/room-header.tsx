"use client";

import { Share2, Users, Trash2, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDemo } from "@/lib/demo-context";
import { deleteRoom } from "@/lib/api";

interface RoomHeaderProps {
  roomName: string;
  onlineCount?: number;
  isConnected?: boolean;
  roomId?: string;
  roomCode?: string;
  isOwner?: boolean;
}

export function RoomHeader({
  roomName,
  onlineCount: onlineCountProp,
  isConnected,
  roomId,
  roomCode,
  isOwner,
}: RoomHeaderProps) {
  const router = useRouter();
  const { rooms, isDemoMode } = useDemo();
  const [shareCopied, setShareCopied] = useState(false);
  const currentRoom = rooms[0];
  const participantCount =
    onlineCountProp ?? currentRoom?.participants.length ?? 0;

  async function handleShare() {
    if (!roomId || isDemoMode) return;
    const url = `${typeof window !== "undefined" ? window.location.origin : ""}/room/${roomId}${roomCode ? `?code=${roomCode}` : ""}`;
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
    if (!confirm("Are you sure you want to delete this room? This cannot be undone.")) return;
    try {
      await deleteRoom(roomId);
      router.push("/rooms");
      router.refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to delete room");
    }
  }

  return (
    <header className="fixed left-0 right-0 top-24 z-40 px-4 pt-2">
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
                  onClick={handleDelete}
                >
                  <Trash2 className="size-4" />
                  Delete room
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </header>
  );
}
