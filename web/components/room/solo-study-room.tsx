"use client";

import { useState } from "react";
import { Crosshair, Maximize2, Minimize2 } from "lucide-react";
import { useIsDemoMode, useDemo } from "@/lib/demo-context";
import { useRoomWebSocket } from "@/lib/use-room-ws";
import { useFocusMode } from "@/lib/focus-mode-context";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { RoomHeader } from "./room-header";
import { PomodoroTimer } from "./pomodoro-timer";
import { RoomSidebar } from "./room-sidebar";
import { ParticipantsPanel } from "./participants-panel";
import { BreakVoicePanel } from "./break-voice-panel";
import { updateRoom, type RoomPublic, type RoomParticipant } from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface SoloStudyRoomProps {
  room?: RoomPublic;
  roomName?: string;
  roomId?: string;
  currentUserId?: string | null;
  onRoomUpdated?: () => void | Promise<void>;
}

export function SoloStudyRoom({
  room,
  roomName = "My Study Room",
  roomId,
  currentUserId,
  onRoomUpdated,
}: Readonly<SoloStudyRoomProps>) {
  const isDemoMode = useIsDemoMode();
  const { rooms: demoRooms } = useDemo();
  const {
    isFocusMode,
    isBrowserFullscreen,
    toggleFocusMode,
    toggleBrowserFullscreen,
  } = useFocusMode();
  const { showToast } = useToast();
  const [currentPhase, setCurrentPhase] = useState<"work" | "break">("work");
  const [longBreakMinutes, setLongBreakMinutes] = useState(10);
  const { onlineUserIds, lastPomodoroStart, pomodoroResetSignal, pomodoroPauseSignal, chatMessages, aiSharedEvents, isConnected, sendPomodoroStart, sendPomodoroReset, sendPomodoroPause, sendChatMessage, sendVoiceEvent, sendAISharedEvent, lastVoiceSignal } =
    useRoomWebSocket({
      roomId,
      enabled: !!roomId && !isDemoMode,
    });
  const isOwner = !!(room && currentUserId && room.owner_id === currentUserId);
  const participants: RoomParticipant[] = room?.participants ?? demoRooms[0]?.participants ?? [];
  const backgroundImageUrl =
    room?.background_image_url && room.background_image_url.length > 0
      ? `${API_BASE}/uploads/${room.background_image_url}`
      : null;

  const canEditTimerSettings = Boolean(roomId && isOwner && !isDemoMode);

  const handleSaveTimerSettings = async ({
    pomodoroMinutes,
    shortBreakMinutes,
    longBreakMinutes: nextLongBreakMinutes,
  }: {
    pomodoroMinutes: number;
    shortBreakMinutes: number;
    longBreakMinutes: number;
  }) => {
    if (!roomId || !isOwner || isDemoMode) {
      throw new Error("Only room owner can edit timer settings.");
    }
    await updateRoom(roomId, {
      study_duration_minutes: pomodoroMinutes,
      break_duration_minutes: shortBreakMinutes,
    });
    setLongBreakMinutes(nextLongBreakMinutes);
    await onRoomUpdated?.();
    showToast("Pomodoro settings saved.", "success");
  };

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50"
      style={
        backgroundImageUrl
          ? {
              backgroundImage: isFocusMode
                ? `linear-gradient(rgba(24,18,16,0.58), rgba(28,20,17,0.64)), url(${backgroundImageUrl})`
                : `linear-gradient(rgba(255,255,255,0.82), rgba(255,255,255,0.86)), url(${backgroundImageUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
      {!isFocusMode && (
        <RoomHeader
          roomName={roomName}
          onlineCount={onlineUserIds.size}
          isConnected={isConnected}
          roomId={roomId}
          roomCode={room?.room_code}
          isOwner={isOwner}
          onRoomUpdated={onRoomUpdated}
          isFocusMode={isFocusMode}
          onEnterFocusMode={() => toggleFocusMode()}
        />
      )}
      <main
        className={`flex min-h-screen flex-col items-center justify-center px-4 ${
          isFocusMode ? "pb-20 pt-28" : "pb-24 pt-48"
        }`}
      >
        <PomodoroTimer
          onPomodoroStart={sendPomodoroStart}
          onPomodoroReset={sendPomodoroReset}
          onPomodoroPause={sendPomodoroPause}
          syncedPomodoro={lastPomodoroStart}
          pomodoroResetSignal={pomodoroResetSignal}
          pomodoroPauseSignal={pomodoroPauseSignal}
          workSeconds={(room?.study_duration_minutes ?? 25) * 60}
          breakSeconds={(room?.break_duration_minutes ?? 5) * 60}
          longBreakSeconds={longBreakMinutes * 60}
          canEditSettings={canEditTimerSettings}
          onSaveSettings={handleSaveTimerSettings}
          onPhaseChange={setCurrentPhase}
          isFocusFullscreen={isFocusMode || isBrowserFullscreen}
        />
        {!isDemoMode && currentPhase === "break" && (
          <BreakVoicePanel
            isBreak={currentPhase === "break"}
            currentUserId={currentUserId}
            participants={participants}
            isOwner={isOwner}
            sendVoiceEvent={sendVoiceEvent}
            lastVoiceSignal={lastVoiceSignal}
          />
        )}
      </main>
      <RoomSidebar
        roomId={roomId}
        currentUserId={currentUserId}
        chatMessages={chatMessages}
        sendChatMessage={sendChatMessage}
        aiSharedEvents={aiSharedEvents}
        sendAISharedEvent={sendAISharedEvent}
        isConnected={isConnected}
        hideUntilHover={isFocusMode}
      />
      <ParticipantsPanel
        participants={participants}
        onlineUserIds={onlineUserIds}
        hideUntilHover={isFocusMode}
      />
      <div className="group fixed bottom-0 right-0 z-50">
        {isFocusMode && (
          <div className="absolute bottom-0 right-0 h-24 w-44" aria-hidden />
        )}
        <div
          className={`mb-4 mr-4 flex items-center gap-2 transition-all duration-300 ${
            isFocusMode
              ? "translate-y-6 opacity-0 pointer-events-none group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto"
              : ""
          }`}
        >
          <Button
            type="button"
            size="sm"
            variant={isFocusMode ? "default" : "outline"}
            className={`rounded-full ${
              isFocusMode ? "bg-rust-brown-700 hover:bg-rust-brown-800" : "bg-white/80"
            }`}
            onClick={() => toggleFocusMode()}
          >
            <Crosshair className="size-4" />
            {isFocusMode ? "Exit focus" : "Focus"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full bg-white/80"
            onClick={() => void toggleBrowserFullscreen()}
          >
            {isBrowserFullscreen ? (
              <>
                <Minimize2 className="size-4" />
                Exit fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="size-4" />
                Fullscreen
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
