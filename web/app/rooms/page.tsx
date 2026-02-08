"use client";

import Link from "next/link";
import { Users, Lock, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo-context";

export default function RoomsPage() {
  const { rooms, isDemoMode } = useDemo();

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto px-4 py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-rust-brown-900 md:text-4xl">Study rooms</h1>
            <p className="mt-2 text-muted-foreground">
              Join a room with a code or create your own.
            </p>
          </div>
          {isDemoMode && (
            <span className="rounded-full bg-tea-green px-3 py-1 text-sm font-medium text-rust-brown-900">
              Demo – sample rooms
            </span>
          )}
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => (
            <div
              key={room.id}
              className="flex flex-col rounded-2xl border border-rust-brown-200 bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold text-foreground">{room.name}</h2>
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
              {room.description && (
                <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{room.description}</p>
              )}
              <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="size-4" />
                <span>
                  {room.participants.length} / {room.max_participants}
                </span>
                <span className="text-xs">· {room.room_code}</span>
              </div>
              <Link href="/room" className="mt-4 block">
                <Button size="sm" className="w-full rounded-xl bg-primary hover:bg-rust-brown-600">
                  Join room
                </Button>
              </Link>
            </div>
          ))}
        </div>

        <div className="mt-8">
          <Button variant="outline" className="rounded-2xl border-rust-brown-300" disabled>
            Create room (connect API to enable)
          </Button>
        </div>

        <div className="mt-8">
          <Link href="/">
            <Button variant="ghost" className="text-muted-foreground hover:text-foreground">
              Back to home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
