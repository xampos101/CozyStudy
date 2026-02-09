"use client";

import { useIsDemoMode, useDemo } from "@/lib/demo-context";
import { useRoomWebSocket } from "@/lib/use-room-ws";
import { RoomHeader } from "./room-header";
import { PomodoroTimer } from "./pomodoro-timer";
import { RoomSidebar } from "./room-sidebar";
import { ParticipantsPanel } from "./participants-panel";
import type { RoomPublic, RoomParticipant } from "@/lib/api";

interface SoloStudyRoomProps {
  room?: RoomPublic;
  roomName?: string;
  roomId?: string;
  currentUserId?: string;
}

export function SoloStudyRoom({
  room,
  roomName = "My Study Room",
  roomId,
  currentUserId,
}: Readonly<SoloStudyRoomProps>) {
  const isDemoMode = useIsDemoMode();
  const { rooms: demoRooms } = useDemo();
  const { onlineUserIds, lastPomodoroStart, pomodoroResetSignal, pomodoroPauseSignal, chatMessages, isConnected, sendPomodoroStart, sendPomodoroReset, sendPomodoroPause, sendChatMessage } =
    useRoomWebSocket({
      roomId,
      enabled: !!roomId && !isDemoMode,
    });
  const isOwner = !!(room && currentUserId && room.owner_id === currentUserId);
  const participants: RoomParticipant[] = room?.participants ?? demoRooms[0]?.participants ?? [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <RoomHeader
        roomName={roomName}
        onlineCount={onlineUserIds.size}
        isConnected={isConnected}
        roomId={roomId}
        roomCode={room?.room_code}
        isOwner={isOwner}
      />
      <main className="flex min-h-screen flex-col items-center justify-center px-4 pb-24 pt-48">
        <PomodoroTimer
          onPomodoroStart={sendPomodoroStart}
          onPomodoroReset={sendPomodoroReset}
          onPomodoroPause={sendPomodoroPause}
          syncedPomodoro={lastPomodoroStart}
          pomodoroResetSignal={pomodoroResetSignal}
          pomodoroPauseSignal={pomodoroPauseSignal}
        />
      </main>
      <RoomSidebar
        roomId={roomId}
        chatMessages={chatMessages}
        sendChatMessage={sendChatMessage}
        isConnected={isConnected}
      />
      <ParticipantsPanel participants={participants} onlineUserIds={onlineUserIds} />
    </div>
  );
}
