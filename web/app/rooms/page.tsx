"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import { Users, Lock, Globe, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDemo } from "@/lib/demo-context";
import {
  createRoom,
  joinRoom,
  joinRoomById,
  listRooms,
  discoverRooms,
  deleteRoom,
  getMe,
  type RoomPublic,
} from "@/lib/api";

export default function RoomsPage() {
  const router = useRouter();
  const { rooms: demoRooms, isDemoMode } = useDemo();
  const [rooms, setRooms] = useState<RoomPublic[]>([]);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [joinSubmitting, setJoinSubmitting] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createMax, setCreateMax] = useState(10);
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [discoverRoomsList, setDiscoverRoomsList] = useState<RoomPublic[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const fetchRooms = useCallback(async () => {
    try {
      const list = await listRooms();
      setRooms(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load rooms");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      return;
    }
    fetchRooms();
  }, [isDemoMode, fetchRooms]);

  useEffect(() => {
    if (isDemoMode) return;
    getMe()
      .then((u) => setCurrentUserId(u.id))
      .catch(() => setCurrentUserId(null));
  }, [isDemoMode]);

  useEffect(() => {
    if (isDemoMode) return;
    setDiscoverLoading(true);
    discoverRooms(20)
      .then(setDiscoverRoomsList)
      .catch(() => setDiscoverRoomsList([]))
      .finally(() => setDiscoverLoading(false));
  }, [isDemoMode]);

  const displayRooms = isDemoMode
    ? demoRooms.map((r) => ({
        id: r.id,
        owner_id: r.owner_id ?? "demo-user-1",
        name: r.name,
        description: r.description ?? null,
        max_participants: r.max_participants,
        is_public: r.is_public,
        room_code: r.room_code,
        participants: r.participants,
      }))
    : rooms;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim() || isDemoMode) return;
    setCreateSubmitting(true);
    setError(null);
    try {
      const room = await createRoom({
        name: createName.trim(),
        description: createDesc.trim() || null,
        max_participants: createMax,
        is_public: createIsPublic,
      });
      setShowCreate(false);
      setCreateName("");
      setCreateDesc("");
      setCreateMax(10);
      setCreateIsPublic(true);
      router.push(`/room/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create room");
    } finally {
      setCreateSubmitting(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code || isDemoMode) return;
    setJoinSubmitting(true);
    setError(null);
    try {
      const room = await joinRoom(code);
      setShowJoin(false);
      setJoinCode("");
      router.push(`/room/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to join room");
    } finally {
      setJoinSubmitting(false);
    }
  }

  async function handleJoinById(roomId: string) {
    if (isDemoMode) return;
    setError(null);
    try {
      const room = await joinRoomById(roomId);
      router.push(`/room/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to join room");
    }
  }

  async function handleDeleteRoom(roomId: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (isDemoMode) return;
    if (!confirm("Are you sure you want to delete this room? This cannot be undone.")) return;
    setError(null);
    try {
      await deleteRoom(roomId);
      setRooms((prev) => prev.filter((r) => r.id !== roomId));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete room");
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto px-4 py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-rust-brown-900 md:text-4xl">
              Study rooms
            </h1>
            <p className="mt-2 text-muted-foreground">
              Join a room with a code or create your own.
            </p>
          </div>
          <div className="flex gap-2">
            {isDemoMode && (
              <span className="rounded-full bg-tea-green px-3 py-1 text-sm font-medium text-rust-brown-900">
                Demo – sample rooms
              </span>
            )}
            {!isDemoMode && (
              <>
                <Button
                  variant="outline"
                  className="rounded-2xl border-rust-brown-300"
                  onClick={() => {
                    setError(null);
                    setShowJoin(true);
                  }}
                >
                  Join with code
                </Button>
                <Button
                  className="rounded-2xl bg-primary hover:bg-rust-brown-600"
                  onClick={() => {
                    setError(null);
                    setShowCreate(true);
                  }}
                >
                  Create room
                </Button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-destructive/10 px-4 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {!isDemoMode && (
          <section className="mt-8">
            <h2 className="text-xl font-semibold text-rust-brown-900 mb-4">
              Discover public rooms
            </h2>
            {discoverLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground py-4">
                <Loader2 className="size-4 animate-spin" />
                Loading…
              </div>
            ) : discoverRoomsList.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No public rooms to discover right now.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {discoverRoomsList.map((room) => (
                  <div
                    key={room.id}
                    className="flex flex-col rounded-2xl border border-rust-brown-200 bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-foreground">{room.name}</h3>
                      <span className="flex items-center gap-1 rounded-full bg-soft-peach px-2 py-0.5 text-xs text-rust-brown-800">
                        <Globe className="size-3" />
                        Public
                      </span>
                    </div>
                    {room.description && (
                      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                        {room.description}
                      </p>
                    )}
                    <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                      <Users className="size-4" />
                      <span>
                        {room.participants.length} / {room.max_participants}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      className="mt-4 w-full rounded-xl bg-primary hover:bg-rust-brown-600"
                      onClick={() => handleJoinById(room.id)}
                    >
                      Join room
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <h2 className="mt-12 text-xl font-semibold text-rust-brown-900 mb-4">
          My rooms
        </h2>
        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading rooms…
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {displayRooms.map((room) => (
              <div
                key={room.id}
                className="flex flex-col rounded-2xl border border-rust-brown-200 bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-foreground">{room.name}</h2>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isDemoMode && currentUserId && room.owner_id === currentUserId && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={(e) => handleDeleteRoom(room.id, e)}
                        title="Delete room"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                    {room.is_public ? (
                    <span className="flex items-center gap-1 rounded-full bg-soft-peach px-2 py-0.5 text-xs text-rust-brown-800">
                      <Globe className="size-3" />
                      Public
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 rounded-full bg-rust-brown-200 px-2 py-0.5 text-xs text-rust-brown-800">
                      <Lock className="size-3" />
                      Private
                    </span>
                  )}
                  </div>
                </div>
                {room.description && (
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                    {room.description}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="size-4" />
                  <span>
                    {room.participants.length} / {room.max_participants}
                  </span>
                  <span className="text-xs">· {room.room_code}</span>
                </div>
                <Link href={`/room/${room.id}`} className="mt-4 block">
                  <Button
                    size="sm"
                    className="w-full rounded-xl bg-primary hover:bg-rust-brown-600"
                  >
                    Join room
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        )}

        {isDemoMode && (
          <div className="mt-8">
            <Button
              variant="outline"
              className="rounded-2xl border-rust-brown-300"
              disabled
            >
              Create room (switch to Live mode to enable)
            </Button>
          </div>
        )}

        <div className="mt-8">
          <Link href="/">
            <Button
              variant="ghost"
              className="text-muted-foreground hover:text-foreground"
            >
              Back to home
            </Button>
          </Link>
        </div>
      </div>

      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !createSubmitting && setShowCreate(false)}
          role="dialog"
          aria-modal
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-semibold text-foreground">Create room</h2>
            {error && (
              <div className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="mt-4 grid gap-4">
              <div>
                <Label htmlFor="create-name">Room name</Label>
                <Input
                  id="create-name"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="My study room"
                  required
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="create-desc">Description (optional)</Label>
                <Input
                  id="create-desc"
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  placeholder="Study together..."
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="create-max">Max participants</Label>
                <Input
                  id="create-max"
                  type="number"
                  min={2}
                  max={50}
                  value={createMax}
                  onChange={(e) => setCreateMax(parseInt(e.target.value, 10) || 10)}
                  className="mt-1"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="create-private"
                  checked={!createIsPublic}
                  onChange={(e) => setCreateIsPublic(!e.target.checked)}
                  className="rounded border-rust-brown-300"
                />
                <Label htmlFor="create-private" className="cursor-pointer">
                  Private room (join only with code or invite link)
                </Label>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreate(false)}
                  disabled={createSubmitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createSubmitting}>
                  {createSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Creating…
                    </>
                  ) : (
                    "Create"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showJoin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !joinSubmitting && setShowJoin(false)}
          role="dialog"
          aria-modal
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-semibold text-foreground">
              Join with code
            </h2>
            {error && (
              <div className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}
            <form onSubmit={handleJoin} className="mt-4 grid gap-4">
              <div>
                <Label htmlFor="join-code">Room code</Label>
                <Input
                  id="join-code"
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(e.target.value.toUpperCase().slice(0, 10))
                  }
                  placeholder="ABCD1234"
                  required
                  className="mt-1 font-mono"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowJoin(false)}
                  disabled={joinSubmitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={joinSubmitting}>
                  {joinSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Joining…
                    </>
                  ) : (
                    "Join"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
