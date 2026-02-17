"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  createRoomWebSocket,
  type IncomingMessage,
  type PomodoroStartRequest,
  type PomodoroStartPayload,
} from "./ws-client";

export interface RoomChatMessagePayload {
  id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
}

export interface UseRoomWsOptions {
  roomId: string | undefined;
  enabled?: boolean;
}

export function useRoomWebSocket({ roomId, enabled = true }: UseRoomWsOptions) {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [lastPomodoroStart, setLastPomodoroStart] = useState<
    (PomodoroStartPayload & { user_id: string }) | null
  >(null);
  const [pomodoroResetSignal, setPomodoroResetSignal] = useState(0);
  const [pomodoroPauseSignal, setPomodoroPauseSignal] = useState(0);
  const [chatMessages, setChatMessages] = useState<RoomChatMessagePayload[]>([]);
  const [aiSharedEvents, setAiSharedEvents] = useState<IncomingMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [lastVoiceSignal, setLastVoiceSignal] = useState<IncomingMessage | null>(null);
  const handleRef = useRef<ReturnType<typeof createRoomWebSocket> | null>(null);

  const sendPomodoroStart = useCallback((payload: PomodoroStartRequest) => {
    handleRef.current?.sendPomodoroStart(payload);
  }, []);

  const sendPomodoroReset = useCallback(() => {
    handleRef.current?.sendPomodoroReset();
  }, []);

  const sendPomodoroPause = useCallback(() => {
    handleRef.current?.sendPomodoroPause();
  }, []);

  const sendChatMessage = useCallback((content: string) => {
    handleRef.current?.sendChatMessage(content);
  }, []);

  const sendVoiceEvent = useCallback(
    (
      type: "voice_join" | "voice_leave" | "voice_mute_user" | "webrtc_offer" | "webrtc_answer" | "webrtc_ice",
      payload: Record<string, unknown>
    ) => {
      handleRef.current?.sendVoiceEvent(type, payload);
    },
    []
  );

  const sendAISharedEvent = useCallback(
    (
      type: "ai_shared_message" | "ai_shared_typing" | "ai_shared_citations",
      payload: Record<string, unknown>
    ) => {
      handleRef.current?.sendAISharedEvent(type, payload);
    },
    []
  );

  useEffect(() => {
    if (!roomId || !enabled) return;

    const handle = createRoomWebSocket(roomId, {
      onMessage: (msg) => {
        if (msg.type === "presence" && msg.payload?.user_id) {
          setOnlineUserIds((prev) => {
            const next = new Set(prev);
            const uid = String(msg.payload!.user_id);
            if (msg.payload!.status === "joined") {
              next.add(uid);
            } else if (msg.payload!.status === "left") {
              next.delete(uid);
            }
            return next;
          });
        } else if (msg.type === "pomodoro_reset") {
          setLastPomodoroStart(null);
          setPomodoroResetSignal((n) => n + 1);
        } else if (msg.type === "pomodoro_pause") {
          setPomodoroPauseSignal((n) => n + 1);
        } else if (msg.type === "pomodoro_start" && msg.payload) {
          const p = msg.payload as Record<string, unknown>;
          if (
            typeof p?.duration_minutes === "number" &&
            typeof p?.started_at === "string" &&
            typeof p?.session_type === "string"
          ) {
            setLastPomodoroStart({
              duration_minutes: p.duration_minutes,
              started_at: p.started_at,
              session_type: p.session_type as "pomodoro" | "short_break" | "long_break",
              user_id: String(p.user_id ?? ""),
            });
          }
        } else if (msg.type === "chat_message" && msg.payload) {
          const p = msg.payload as Record<string, unknown>;
          if (
            typeof p?.id === "string" &&
            typeof p?.user_id === "string" &&
            typeof p?.username === "string" &&
            typeof p?.content === "string" &&
            typeof p?.created_at === "string"
          ) {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === p.id)) return prev;
              return [
                ...prev,
                {
                  id: p.id,
                  user_id: p.user_id,
                  username: p.username,
                  content: p.content,
                  created_at: p.created_at,
                } as RoomChatMessagePayload,
              ];
            });
          } else {
            console.warn("Ignored invalid chat payload", msg.payload);
          }
        } else if (
          msg.type === "voice_join" ||
          msg.type === "voice_leave" ||
          msg.type === "voice_mute_user" ||
          msg.type === "webrtc_offer" ||
          msg.type === "webrtc_answer" ||
          msg.type === "webrtc_ice"
        ) {
          setLastVoiceSignal(msg);
        } else if (
          msg.type === "ai_shared_message" ||
          msg.type === "ai_shared_typing" ||
          msg.type === "ai_shared_citations"
        ) {
          setAiSharedEvents((prev) => [...prev, msg]);
        }
      },
      onOpen: () => setIsConnected(true),
      onClose: () => setIsConnected(false),
    });

    handleRef.current = handle;
    handle.connect();

    return () => {
      handle.disconnect();
      handleRef.current = null;
      setOnlineUserIds(new Set());
      setLastPomodoroStart(null);
      setChatMessages([]);
      setLastVoiceSignal(null);
      setAiSharedEvents([]);
      setIsConnected(false);
    };
  }, [roomId, enabled]);

  return {
    onlineUserIds,
    lastPomodoroStart,
    pomodoroResetSignal,
    pomodoroPauseSignal,
    chatMessages,
    isConnected,
    lastVoiceSignal,
    sendPomodoroStart,
    sendPomodoroReset,
    sendPomodoroPause,
    sendChatMessage,
    sendVoiceEvent,
    sendAISharedEvent,
    aiSharedEvents,
  };
}
