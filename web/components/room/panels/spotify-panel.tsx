"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

export function SpotifyPanel() {
  return (
    <div className="text-rust-brown-950 rounded-3xl shadow-xl p-4 h-full flex flex-col">
      <h2 className="text-lg font-semibold mb-4">Spotify</h2>
      <ScrollArea className="flex-1 pr-4">
        <div className="space-y-3">
          <Card className="rounded-3xl border-rust-brown-200">
            <CardHeader className="py-3 px-4">
              <CardTitle className="text-sm font-medium">Focus playlists</CardTitle>
            </CardHeader>
            <CardContent className="py-0 px-4 pb-3 text-sm text-rust-brown-950/80">
              Connect your Spotify account to see playlists here.
            </CardContent>
          </Card>
          <p className="text-sm text-rust-brown-950/70">OAuth integration coming soon.</p>
        </div>
      </ScrollArea>
    </div>
  );
}
