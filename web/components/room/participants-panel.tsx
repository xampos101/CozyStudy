"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import type { RoomParticipant } from "@/lib/api";
import { Button } from "@/components/ui/button";

interface ParticipantsPanelProps {
  participants: RoomParticipant[];
  onlineUserIds: Set<string>;
  hideUntilHover?: boolean;
  /** Current user id (to hide "Add friend" for self). */
  currentUserId?: string | null;
  /** User ids that are already friends. */
  friendIds?: Set<string>;
  /** User ids to whom current user has sent a pending friend request. */
  pendingRequestReceiverIds?: Set<string>;
  /** Called when user clicks "Add friend" for a participant. */
  onSendFriendRequest?: (userId: string) => void | Promise<void>;
}

function getInitial(name: string | null | undefined, username: string): string {
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      const lastPart = parts.at(-1) ?? "";
      return (parts[0][0] + lastPart[0]).toUpperCase();
    }
    return name[0].toUpperCase();
  }
  return username[0].toUpperCase();
}

export function ParticipantsPanel({
  participants,
  onlineUserIds,
  hideUntilHover = false,
  currentUserId,
  friendIds = new Set(),
  pendingRequestReceiverIds = new Set(),
  onSendFriendRequest,
}: Readonly<ParticipantsPanelProps>) {
  const [sendingUserId, setSendingUserId] = useState<string | null>(null);
  const showFriendActions =
    currentUserId != null && onSendFriendRequest != null;

  if (participants.length === 0) return null;

  return (
    <div className="group fixed bottom-0 left-0 z-30">
      {hideUntilHover && (
        <div className="absolute bottom-0 left-0 h-24 w-44" aria-hidden />
      )}
      <aside
        className={`mb-4 ml-4 rounded-2xl border border-rust-brown-200 bg-card/95 shadow-xl backdrop-blur transition-all duration-300 supports-[backdrop-filter]:bg-card/80 ${
          hideUntilHover
            ? "translate-y-6 opacity-0 pointer-events-none group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto"
            : ""
        }`}
      >
        <div className="flex items-center gap-2 px-3 pt-2">
          <Users className="size-4 text-muted-foreground" />
          <span className="text-xs font-medium text-rust-brown-800">
            Participants ({participants.length})
          </span>
        </div>
        <ul className="max-h-40 overflow-y-auto p-2 space-y-1">
          {participants.map((p) => {
            const isOnline = onlineUserIds.has(p.id);
            const isSelf = p.id === currentUserId;
            const isFriend = friendIds.has(p.id);
            const isPending = pendingRequestReceiverIds.has(p.id);
            const canAddFriend = showFriendActions && !isSelf && !isFriend && !isPending;
            const showPending = showFriendActions && !isSelf && isPending;

            return (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-sm"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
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
                </div>
                {canAddFriend && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 rounded-lg text-xs"
                    disabled={sendingUserId === p.id}
                    onClick={async () => {
                      setSendingUserId(p.id);
                      try {
                        await onSendFriendRequest?.(p.id);
                      } finally {
                        setSendingUserId(null);
                      }
                    }}
                  >
                    {sendingUserId === p.id ? "…" : "Add friend"}
                  </Button>
                )}
                {showPending && (
                  <span className="shrink-0 text-xs text-muted-foreground">Pending</span>
                )}
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
