"use client";

import { RoomHeader } from "./room-header";
import { PomodoroTimer } from "./pomodoro-timer";
import { RoomSidebar } from "./room-sidebar";

interface SoloStudyRoomProps {
  roomName?: string;
}

export function SoloStudyRoom({ roomName = "My Study Room" }: SoloStudyRoomProps) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <RoomHeader roomName={roomName} />
      <main className="flex min-h-screen flex-col items-center justify-center px-4 pb-24 pt-20">
        <PomodoroTimer />
      </main>
      <RoomSidebar />
    </div>
  );
}
