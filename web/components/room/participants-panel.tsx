"use client";

import { Users } from "lucide-react";
import type { RoomParticipant } from "@/lib/api";

interface ParticipantsPanelProps {
  participants: RoomParticipant[];
  onlineUserIds: Set<string>;
}

function getInitial(name: string | null | undefined, username: string): string {
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name[0].toUpperCase();
  }
  return username[0].toUpperCase();
}

export function ParticipantsPanel({ participants, onlineUserIds }: ParticipantsPanelProps) {
  if (participants.length === 0) return null;

  return (
    <aside className="fixed bottom-4 left-4 z-30 rounded-2xl border border-rust-brown-200 bg-card/95 shadow-xl backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="flex items-center gap-2 px-3 pt-2">
        <Users className="size-4 text-muted-foreground" />
        <span className="text-xs font-medium text-rust-brown-800">
          Participants ({participants.length})
        </span>
      </div>
      <ul className="max-h-40 overflow-y-auto p-2 space-y-1">
        {participants.map((p) => {
          const isOnline = onlineUserIds.has(p.id);
          return (
            <li
              key={p.id}
              className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm"
            >
              <div className="relative shrink-0">
                <div
                  className="flex size-8 items-center justify-center rounded-full bg-soft-peach text-sm font-medium text-rust-brown-800"
                  title={p.full_name ?? p.username}
                >
                  {getInitial(p.full_name, p.username)}
                </div>
                {isOnline && (
                  <span
                    className="absolute bottom-0 right-0 size-2 rounded-full bg-tea-green ring-2 ring-card"
                    title="Online"
                  />
                )}
              </div>
              <span className="truncate text-rust-brown-900">
                {p.full_name || p.username}
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
