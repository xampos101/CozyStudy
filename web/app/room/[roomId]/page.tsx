"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { SoloStudyRoom } from "@/components/room/solo-study-room";
import { useIsDemoMode } from "@/lib/demo-context";
import {
  getRoom,
  getMe,
  getRoomPreview,
  joinRoom,
  type RoomPublic,
  type RoomPreviewPublic,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomId = params.roomId as string;
  const codeFromUrl = searchParams.get("code") ?? "";
  const isDemoMode = useIsDemoMode();
  const [room, setRoom] = useState<RoomPublic | null>(null);
  const [preview, setPreview] = useState<RoomPreviewPublic | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(codeFromUrl);
  const [joinPassword, setJoinPassword] = useState("");
  const [joinSubmitting, setJoinSubmitting] = useState(false);

  const refetchRoom = useCallback(async () => {
    if (isDemoMode || !roomId) return;
    try {
      const updated = await getRoom(roomId);
      setRoom(updated);
    } catch {
      // keep current UI state if refresh fails
    }
  }, [isDemoMode, roomId]);

  useEffect(() => {
    if (isDemoMode) return;
    if (!roomId) return;
    getMe()
      .then((u) => setCurrentUserId(u.id))
      .catch(() => setCurrentUserId(null));
  }, [roomId, isDemoMode]);

  useEffect(() => {
    if (isDemoMode) return;
    if (!roomId) return;
    setError(null);
    setPreview(null);
    getRoom(roomId)
      .then((r) => {
        setRoom(r);
        setPreview(null);
      })
      .catch(() => {
        getRoomPreview(roomId)
          .then((p) => {
            setPreview(p);
            setRoom(null);
            if (codeFromUrl && !joinCode) setJoinCode(codeFromUrl);
          })
          .catch(() => {
            setError("Room not found");
          });
      });
  }, [roomId, isDemoMode, codeFromUrl, joinCode]);

  useEffect(() => {
    if (codeFromUrl && preview) setJoinCode(codeFromUrl);
  }, [codeFromUrl, preview]);

  async function handleJoinFromPreview(e: React.FormEvent) {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setJoinSubmitting(true);
    setError(null);
    try {
      const joined = await joinRoom(code, joinPassword.trim() || undefined);
      setRoom(joined);
      setPreview(null);
      router.replace(`/room/${roomId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to join");
    } finally {
      setJoinSubmitting(false);
    }
  }

  if (error && !preview) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
        <p className="text-destructive">{error}</p>
        <button
          type="button"
          onClick={() => router.push("/rooms")}
          className="text-primary hover:underline"
        >
          Back to rooms
        </button>
      </div>
    );
  }

  if (preview) {
    const isFull =
      preview.participant_count >= preview.max_participants;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-xl">
          <h1 className="text-xl font-semibold text-rust-brown-950">{preview.name}</h1>
          {preview.description && (
            <p className="mt-2 text-sm text-muted-foreground">{preview.description}</p>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            {preview.online_count ?? preview.participant_count} / {preview.max_participants} participants
          </p>
          {isFull ? (
            <>
              <p className="mt-4 text-sm text-muted-foreground">
                This room is full. You cannot join.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/rooms")}
                className="mt-6 w-full"
              >
                Back to rooms
              </Button>
            </>
          ) : (
            <form onSubmit={handleJoinFromPreview} className="mt-6 grid gap-4">
              <div>
                <Label htmlFor="join-code-preview">Room code</Label>
                <Input
                  id="join-code-preview"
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
                <Label htmlFor="join-password-preview">Room password (required for private rooms)</Label>
                <Input
                  id="join-password-preview"
                  type="password"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  placeholder="Leave empty for public rooms"
                  className="mt-1"
                />
              </div>
              {error && (
                <p className="text-sm text-destructive">{error}</p>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/rooms")}
                  className="flex-1"
                >
                  Back
                </Button>
                <Button
                  type="submit"
                  disabled={joinSubmitting}
                  className="flex-1 rounded-xl bg-primary hover:bg-rust-brown-600"
                >
                  {joinSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Joining…
                    </>
                  ) : (
                    "Join room"
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (!room && !isDemoMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <SoloStudyRoom
      room={room ?? undefined}
      roomName={room?.name ?? "My Study Room"}
      roomId={roomId}
      currentUserId={currentUserId}
      onRoomUpdated={refetchRoom}
    />
  );
}
