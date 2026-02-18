"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useCallback, useRef } from "react";
import { Users, Lock, Globe, Loader2, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader } from "@/components/ui/dialog";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { useDemo } from "@/lib/demo-context";
import {
  createRoom,
  joinRoom,
  joinRoomById,
  listRooms,
  discoverActiveRooms,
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
  const [createStudyDuration, setCreateStudyDuration] = useState(25);
  const [createBreakDuration, setCreateBreakDuration] = useState(5);
  const [createPassword, setCreatePassword] = useState("");
  const [createPasswordConfirm, setCreatePasswordConfirm] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [discoverRoomsList, setDiscoverRoomsList] = useState<RoomPublic[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [showAllRooms, setShowAllRooms] = useState(false);
  const [discoverSearch, setDiscoverSearch] = useState("");
  const [discoverSearchDebounced, setDiscoverSearchDebounced] = useState("");
  const [filterIsPublic, setFilterIsPublic] = useState<boolean | null>(null);
  const [filterStudyDuration, setFilterStudyDuration] = useState<number | null>(null);
  const [filterBreakDuration, setFilterBreakDuration] = useState<number | null>(null);
  const [filterMaxParticipants, setFilterMaxParticipants] = useState<number | null>(null);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [roomPendingDelete, setRoomPendingDelete] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const discoverSearchRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { showToast } = useToast();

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

  // Debounce search input for discover
  useEffect(() => {
    if (discoverSearchRef.current) clearTimeout(discoverSearchRef.current);
    discoverSearchRef.current = setTimeout(() => {
      setDiscoverSearchDebounced(discoverSearch);
    }, 300);
    return () => {
      if (discoverSearchRef.current) clearTimeout(discoverSearchRef.current);
    };
  }, [discoverSearch]);

  // Fetch active discover rooms when "Show all rooms" is open
  useEffect(() => {
    if (isDemoMode || !showAllRooms) return;
    setDiscoverLoading(true);
    discoverActiveRooms({
      limit: 50,
      min_online: 1,
      search: discoverSearchDebounced.trim() || undefined,
      is_public: filterIsPublic ?? undefined,
      study_duration_minutes: filterStudyDuration ?? undefined,
      break_duration_minutes: filterBreakDuration ?? undefined,
      max_participants: filterMaxParticipants ?? undefined,
    })
      .then(setDiscoverRoomsList)
      .catch(() => setDiscoverRoomsList([]))
      .finally(() => setDiscoverLoading(false));
  }, [
    isDemoMode,
    showAllRooms,
    discoverSearchDebounced,
    filterIsPublic,
    filterStudyDuration,
    filterBreakDuration,
    filterMaxParticipants,
  ]);

  const displayRooms = isDemoMode
    ? demoRooms.map((r) => ({
        id: r.id,
        owner_id: r.owner_id ?? "demo-user-1",
        name: r.name,
        description: r.description ?? null,
        max_participants: r.max_participants,
        is_public: r.is_public,
        room_code: r.room_code,
        study_duration_minutes: 25,
        break_duration_minutes: 5,
        participants: r.participants,
        online_count: r.participants?.length ?? 0,
      }))
    : rooms;

  const myCreatedRooms = currentUserId
    ? displayRooms.filter((r) => r.owner_id === currentUserId)
    : [];

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim() || isDemoMode) return;
    if (!createIsPublic) {
      if (!createPassword.trim()) {
        setError("Password is required for private rooms.");
        return;
      }
      if (createPassword !== createPasswordConfirm) {
        setError("Passwords do not match.");
        return;
      }
    }
    setCreateSubmitting(true);
    setError(null);
    try {
      const room = await createRoom({
        name: createName.trim(),
        description: createDesc.trim() || null,
        max_participants: createMax,
        is_public: createIsPublic,
        password: !createIsPublic ? createPassword : undefined,
        study_duration_minutes: createStudyDuration,
        break_duration_minutes: createBreakDuration,
      });
      setShowCreate(false);
      setCreateName("");
      setCreateDesc("");
      setCreateMax(10);
      setCreateIsPublic(true);
      setCreateStudyDuration(25);
      setCreateBreakDuration(5);
      setCreatePassword("");
      setCreatePasswordConfirm("");
      showToast("Room created successfully.", "success");
      router.push(`/room/${room.id}`);
    } catch (e) {
      if (e instanceof TypeError && e.message === "Failed to fetch") {
        setError(
          "Cannot reach the server. Make sure backend is running and NEXT_PUBLIC_API_URL is correct."
        );
      } else {
        setError(e instanceof Error ? e.message : "Failed to create room");
      }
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
      const room = await joinRoom(code, joinPassword.trim() || undefined);
      setShowJoin(false);
      setJoinCode("");
      setJoinPassword("");
      showToast("Joined room successfully.", "success");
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
    setJoiningRoomId(roomId);
    try {
      const room = await joinRoomById(roomId);
      showToast("Joined room successfully.", "success");
      router.push(`/room/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to join room");
      showToast(e instanceof Error ? e.message : "Failed to join room", "error");
    } finally {
      setJoiningRoomId(null);
    }
  }

  async function handleDeleteRoom(roomId: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (isDemoMode) return;
    setRoomPendingDelete(roomId);
  }

  async function confirmDeleteRoom() {
    const roomId = roomPendingDelete;
    if (!roomId || isDemoMode) return;
    setError(null);
    setDeleteSubmitting(true);
    try {
      await deleteRoom(roomId);
      setRooms((prev) => prev.filter((r) => r.id !== roomId));
      setDiscoverRoomsList((prev) => prev.filter((r) => r.id !== roomId));
      showToast("Room deleted successfully.", "success");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete room");
      showToast(e instanceof Error ? e.message : "Failed to delete room", "error");
    } finally {
      setDeleteSubmitting(false);
      setRoomPendingDelete(null);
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

        <h2 className="mt-8 text-xl font-semibold text-rust-brown-900 mb-4">
          Rooms που δημιούργησα
        </h2>
        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading rooms…
          </div>
        ) : myCreatedRooms.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">
            Δεν έχεις δημιουργήσει ακόμα δωμάτιο.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myCreatedRooms.map((room) => (
              <div
                key={room.id}
                className="flex flex-col rounded-2xl border border-rust-brown-200 bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-foreground">{room.name}</h2>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isDemoMode && currentUserId && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete room ${room.name}`}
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
                    {room.online_count ?? room.participants.length} / {room.max_participants}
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

        {!isDemoMode && (
          <section className="mt-12">
            <Button
              variant="outline"
              className="rounded-2xl border-rust-brown-300"
              onClick={() => setShowAllRooms((v) => !v)}
            >
              {showAllRooms ? (
                <>
                  <ChevronUp className="size-4 mr-2" />
                  Hide all rooms
                </>
              ) : (
                <>
                  <ChevronDown className="size-4 mr-2" />
                  Show all rooms
                </>
              )}
            </Button>
            {showAllRooms && (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                  <Input
                    placeholder="Search by room name or creator..."
                    value={discoverSearch}
                    onChange={(e) => setDiscoverSearch(e.target.value)}
                    className="max-w-xs"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={filterIsPublic === null ? "" : String(filterIsPublic)}
                      onChange={(e) =>
                        setFilterIsPublic(
                          e.target.value === "" ? null : e.target.value === "true"
                        )
                      }
                      className="rounded-lg border border-rust-brown-200 bg-card px-3 py-2 text-sm"
                    >
                      <option value="">All (public + private)</option>
                      <option value="true">Public</option>
                      <option value="false">Private</option>
                    </select>
                    <select
                      value={filterStudyDuration ?? ""}
                      onChange={(e) =>
                        setFilterStudyDuration(
                          e.target.value === "" ? null : Number(e.target.value)
                        )
                      }
                      className="rounded-lg border border-rust-brown-200 bg-card px-3 py-2 text-sm"
                    >
                      <option value="">Pomodoro: any</option>
                      <option value="25">25 min</option>
                      <option value="50">50 min</option>
                      <option value="90">90 min</option>
                    </select>
                    <select
                      value={filterBreakDuration ?? ""}
                      onChange={(e) =>
                        setFilterBreakDuration(
                          e.target.value === "" ? null : Number(e.target.value)
                        )
                      }
                      className="rounded-lg border border-rust-brown-200 bg-card px-3 py-2 text-sm"
                    >
                      <option value="">Break: any</option>
                      <option value="5">5 min</option>
                      <option value="10">10 min</option>
                      <option value="15">15 min</option>
                    </select>
                    <select
                      value={filterMaxParticipants ?? ""}
                      onChange={(e) =>
                        setFilterMaxParticipants(
                          e.target.value === "" ? null : Number(e.target.value)
                        )
                      }
                      className="rounded-lg border border-rust-brown-200 bg-card px-3 py-2 text-sm"
                    >
                      <option value="">Max users: any</option>
                      <option value="5">Up to 5</option>
                      <option value="10">Up to 10</option>
                      <option value="20">Up to 20</option>
                      <option value="50">Up to 50</option>
                    </select>
                  </div>
                </div>
                {discoverLoading ? (
                  <div className="flex items-center gap-2 text-muted-foreground py-4">
                    <Loader2 className="size-4 animate-spin" />
                    Loading active rooms…
                  </div>
                ) : discoverRoomsList.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4">
                    No active rooms right now. Only rooms with at least 1 person online are shown.
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {discoverRoomsList.map((room) => {
                      const isFull =
                        (room.online_count ?? room.participants.length) >= room.max_participants;
                      const displayCount = room.online_count ?? room.participants.length;
                      const isMember = currentUserId && room.participants.some((p) => p.id === currentUserId);
                      return (
                        <div
                          key={room.id}
                          className="flex flex-col rounded-2xl border border-rust-brown-200 bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-foreground">{room.name}</h3>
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
                          {room.owner_username && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              by {room.owner_username}
                            </p>
                          )}
                          {room.description && (
                            <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                              {room.description}
                            </p>
                          )}
                          <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                            <Users className="size-4" />
                            <span>
                              {displayCount} / {room.max_participants} online
                            </span>
                          </div>
                          {isMember ? (
                            <Link href={`/room/${room.id}`} className="mt-4 block">
                              <Button
                                size="sm"
                                className="w-full rounded-xl bg-primary hover:bg-rust-brown-600"
                              >
                                Open room
                              </Button>
                            </Link>
                          ) : room.is_public ? (
                            <Button
                              size="sm"
                              className="mt-4 w-full rounded-xl bg-primary hover:bg-rust-brown-600"
                              disabled={joiningRoomId === room.id || isFull}
                              onClick={() => handleJoinById(room.id)}
                            >
                              {joiningRoomId === room.id ? (
                                <>
                                  <Loader2 className="size-4 animate-spin" />
                                  Joining...
                                </>
                              ) : isFull ? (
                                "Room full"
                              ) : (
                                "Join room"
                              )}
                            </Button>
                          ) : (
                            <Link
                              href={`/room/${room.id}?code=${encodeURIComponent(room.room_code)}`}
                              className="mt-4 block"
                            >
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full rounded-xl"
                              >
                                Private – join with code
                              </Button>
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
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

      <Dialog open={showCreate} onOpenChange={(open) => !createSubmitting && setShowCreate(open)}>
        <DialogContent className="max-h-[90vh] w-full max-w-md overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <h2 className="text-xl font-semibold text-foreground">Create room</h2>
          </DialogHeader>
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
              <div>
                <Label htmlFor="create-study-duration">Study duration (minutes)</Label>
                <Input
                  id="create-study-duration"
                  type="number"
                  min={1}
                  max={180}
                  value={createStudyDuration}
                  onChange={(e) =>
                    setCreateStudyDuration(
                      Math.min(180, Math.max(1, parseInt(e.target.value, 10) || 25))
                    )
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="create-break-duration">Break duration (minutes)</Label>
                <Input
                  id="create-break-duration"
                  type="number"
                  min={1}
                  max={60}
                  value={createBreakDuration}
                  onChange={(e) =>
                    setCreateBreakDuration(
                      Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 5))
                    )
                  }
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
              {!createIsPublic && (
                <>
                  <div>
                    <Label htmlFor="create-password">Room password</Label>
                    <Input
                      id="create-password"
                      type="password"
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      placeholder="Min 4 characters"
                      minLength={4}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="create-password-confirm">Confirm password</Label>
                    <Input
                      id="create-password-confirm"
                      type="password"
                      value={createPasswordConfirm}
                      onChange={(e) => setCreatePasswordConfirm(e.target.value)}
                      placeholder="Repeat password"
                      minLength={4}
                      className="mt-1"
                    />
                  </div>
                </>
              )}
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
        </DialogContent>
      </Dialog>

      <Dialog open={showJoin} onOpenChange={(open) => !joinSubmitting && setShowJoin(open)}>
        <DialogContent className="max-h-[90vh] w-full max-w-md overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <h2 className="text-xl font-semibold text-foreground">
              Join with code
            </h2>
          </DialogHeader>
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
              <div>
                <Label htmlFor="join-password">Room password (required for private rooms)</Label>
                <Input
                  id="join-password"
                  type="password"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  placeholder="Leave empty for public rooms"
                  className="mt-1"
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
        </DialogContent>
      </Dialog>
      <ConfirmationDialog
        open={roomPendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setRoomPendingDelete(null);
        }}
        title="Delete room"
        description="Are you sure you want to delete this room? This action cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={confirmDeleteRoom}
      />
    </div>
  );
}
