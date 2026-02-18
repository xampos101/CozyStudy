"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  listFriends,
  listFriendRequests,
  searchUsers,
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  type FriendPublic,
  type FriendRequestPublic,
  type UserSummary,
} from "@/lib/api";

interface FriendsSidebarProps {
  readonly onClose?: () => void;
}

export function FriendsSidebar({ onClose }: FriendsSidebarProps) {
  const [friends, setFriends] = useState<FriendPublic[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestPublic[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestPublic[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listFriends(),
      listFriendRequests("incoming"),
      listFriendRequests("outgoing"),
    ])
      .then(([f, inc, out]) => {
        if (!cancelled) {
          setFriends(f);
          setIncoming(inc);
          setOutgoing(out);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const t = setTimeout(() => {
      setSearching(true);
      searchUsers(searchQuery, 20)
        .then((r) => setSearchResults(r))
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const friendIds = new Set(friends.map((f) => f.user.id));
  const pendingOutIds = new Set(outgoing.map((r) => r.receiver_id));

  async function handleSendRequest(receiverId: string) {
    try {
      await sendFriendRequest(receiverId);
      const out = await listFriendRequests("outgoing");
      setOutgoing(out);
      setSearchResults((prev) => prev.filter((u) => u.id !== receiverId));
    } catch {
      // ignore
    }
  }

  async function handleAccept(requestId: string) {
    try {
      await acceptFriendRequest(requestId);
      setIncoming((prev) => prev.filter((r) => r.id !== requestId));
      const f = await listFriends();
      setFriends(f);
    } catch {
      // ignore
    }
  }

  async function handleReject(requestId: string) {
    try {
      await rejectFriendRequest(requestId);
      setIncoming((prev) => prev.filter((r) => r.id !== requestId));
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex flex-col gap-4 py-4">
      <div className="space-y-2">
        <Label htmlFor="friends-search-users" className="text-sm font-medium text-muted-foreground">
          Search users
        </Label>
        <Input
          id="friends-search-users"
          placeholder="Username..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="rounded-lg"
        />
        {searching && <p className="text-xs text-muted-foreground">Searching…</p>}
        {searchResults.length > 0 && (
          <ul className="space-y-1 rounded-lg border border-border p-2">
            {searchResults.map((u) => {
              const isFriend = friendIds.has(u.id);
              const isPending = pendingOutIds.has(u.id);
              return (
                <li key={u.id} className="flex items-center justify-between gap-2 py-1">
                  <span className="truncate text-sm font-medium">{u.username}</span>
                  {isFriend ? (
                    <span className="text-xs text-muted-foreground">Friends</span>
                  ) : isPending ? (
                    <span className="text-xs text-muted-foreground">Pending</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg"
                      onClick={() => handleSendRequest(u.id)}
                    >
                      Add friend
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Incoming requests</h3>
        {incoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pending requests.</p>
        ) : (
          <ul className="space-y-2">
            {incoming.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2">
                <span className="truncate text-sm">{r.sender?.username ?? r.sender_id}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="default" className="rounded-lg" onClick={() => handleAccept(r.id)}>
                    Accept
                  </Button>
                  <Button size="sm" variant="outline" className="rounded-lg" onClick={() => handleReject(r.id)}>
                    Reject
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Friends</h3>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : friends.length === 0 ? (
          <p className="text-sm text-muted-foreground">No friends yet. Search and send requests above.</p>
        ) : (
          <ul className="space-y-1">
            {friends.map((f) => (
              <li key={f.user.id} className="flex items-center gap-2 rounded-lg border border-border p-2">
                <span
                  className={`size-2 shrink-0 rounded-full ${f.online ? "bg-green-500" : "bg-muted-foreground/40"}`}
                  title={f.online ? "Online" : "Offline"}
                />
                <span className="truncate text-sm font-medium">{f.user.username}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
