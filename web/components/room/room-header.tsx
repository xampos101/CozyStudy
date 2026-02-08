"use client";

import { Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo-context";

interface RoomHeaderProps {
  roomName: string;
}

export function RoomHeader({ roomName }: RoomHeaderProps) {
  const { rooms, isDemoMode } = useDemo();
  const currentRoom = rooms[0];
  const participantCount = currentRoom?.participants.length ?? 0;

  return (
    <header className="fixed left-0 right-0 top-0 z-40 px-4 pt-4">
      <div className="glass-strong flex items-center justify-between rounded-2xl border-white/30 px-4 py-3 shadow-xl">
        <div className="flex items-center gap-3">
          <h1 className="truncate text-lg font-semibold text-rust-brown-950">{roomName}</h1>
          {isDemoMode && (
            <span className="rounded-full bg-tea-green px-2 py-0.5 text-xs font-medium text-rust-brown-900">
              Demo
            </span>
          )}
          {participantCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-soft-peach px-2 py-0.5 text-xs text-rust-brown-800">
              <Users className="size-3" />
              {participantCount}
            </span>
          )}
        </div>
        <Button
          size="sm"
          className="shrink-0 rounded-2xl bg-primary hover:bg-rust-brown-600 text-white"
        >
          <Share2 className="size-4" />
          Share
        </Button>
      </div>
    </header>
  );
}
