"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useIsDemoMode } from "@/lib/demo-context";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface SpotifyPanelProps {
  roomId?: string;
}

export function SpotifyPanel({ roomId }: SpotifyPanelProps) {
  const isDemoMode = useIsDemoMode();

  const handleConnect = () => {
    const base =
      typeof window !== "undefined" ? window.location.origin : "";
    const returnTo = roomId ? `${base}/room/${roomId}` : `${base}/rooms`;
    window.location.href = `${API_BASE}/api/v1/spotify/authorize?return_to=${encodeURIComponent(returnTo)}`;
  };

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4 shadow-xl">
      <h2 className="mb-4 text-lg font-semibold">Spotify</h2>
      <div className="space-y-3">
        <Card className="rounded-3xl border-rust-brown-200">
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-sm font-medium">Focus playlists</CardTitle>
          </CardHeader>
          <CardContent className="py-0 px-4 pb-3 text-sm text-rust-brown-950/80">
            Connect your Spotify account to see playlists and control music while
            studying.
          </CardContent>
        </Card>
        {isDemoMode ? (
          <p className="text-sm text-rust-brown-950/70">
            Switch to Live mode to connect Spotify.
          </p>
        ) : (
          <Button
            onClick={handleConnect}
            className="rounded-xl bg-[#1DB954] hover:bg-[#1ed760]"
          >
            Connect Spotify
          </Button>
        )}
      </div>
    </div>
  );
}
