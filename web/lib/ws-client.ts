/**
 * WebSocket client for CozyStudy room real-time features.
 * Connects to /api/v1/ws/rooms/{roomId} with cookies for auth.
 * When frontend and backend are on different origins (e.g. :3000 vs :8000), cookies are not sent on the WS handshake; we fetch a token and pass it in the URL.
 * Handles pomodoro sync and presence.
 */

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
const WS_BASE = API_BASE.replace(/^http/, "ws");

export type WSMessageType =
  | "chat_message"
  | "pomodoro_start"
  | "pomodoro_reset"
  | "pomodoro_pause"
  | "presence_ping"
  | "presence"
  | "voice_join"
  | "voice_leave"
  | "voice_mute_user"
  | "webrtc_offer"
  | "webrtc_answer"
  | "webrtc_ice"
  | "ai_shared_message"
  | "ai_shared_typing"
  | "ai_shared_citations";

export interface PomodoroStartPayload {
  duration_minutes: number;
  started_at: string;
  session_type: "pomodoro" | "short_break" | "long_break";
}

export interface PomodoroStartRequest {
  duration_minutes: number;
  started_at?: string;
  session_type: "pomodoro" | "short_break" | "long_break";
}

export interface PresencePayload {
  user_id: string;
  status: "joined" | "left";
}

export interface IncomingMessage {
  type: WSMessageType;
  payload: Record<string, unknown> & { user_id?: string };
}

type MessageHandler = (msg: IncomingMessage) => void;

export interface RoomWebSocketOptions {
  onMessage?: MessageHandler;
  onOpen?: () => void;
  onClose?: () => void;
}

export interface RoomWebSocketHandle {
  sendPomodoroStart: (payload: PomodoroStartRequest) => void;
  sendPomodoroReset: () => void;
  sendPomodoroPause: () => void;
  sendChatMessage: (content: string) => void;
  sendPresencePing: () => void;
  sendVoiceEvent: (type: Extract<WSMessageType, "voice_join" | "voice_leave" | "voice_mute_user" | "webrtc_offer" | "webrtc_answer" | "webrtc_ice">, payload: Record<string, unknown>) => void;
  sendAISharedEvent: (
    type: Extract<WSMessageType, "ai_shared_message" | "ai_shared_typing" | "ai_shared_citations">,
    payload: Record<string, unknown>
  ) => void;
  onlineUserIds: Set<string>;
  lastPomodoroStart: PomodoroStartPayload & { user_id: string } | null;
  isConnected: boolean;
  connect: () => void;
  disconnect: () => void;
}

export function createRoomWebSocket(
  roomId: string,
  options?: MessageHandler | RoomWebSocketOptions
): RoomWebSocketHandle {
  const opts = typeof options === "function" ? { onMessage: options } : options ?? {};
  const url = `${WS_BASE}/api/v1/ws/rooms/${roomId}`;
  let ws: WebSocket | null = null;
  const onlineUserIds = new Set<string>();
  let lastPomodoroStart: (PomodoroStartPayload & { user_id: string }) | null = null;
  let isConnected = false;
  let reconnectAttempts = 0;
  const maxReconnectAttempts = 5;
  const reconnectDelay = 2000;

  function openWs(accessToken: string | null) {
    const wsUrl = accessToken
      ? `${url}${url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(accessToken)}`
      : url;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        isConnected = true;
        reconnectAttempts = 0;
        opts.onOpen?.();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as IncomingMessage;
          if (msg.type === "presence" && msg.payload?.user_id) {
            const uid = String(msg.payload.user_id);
            if (msg.payload.status === "joined") {
              onlineUserIds.add(uid);
            } else if (msg.payload.status === "left") {
              onlineUserIds.delete(uid);
            }
          } else if (msg.type === "pomodoro_start" && msg.payload) {
            const p = msg.payload as Record<string, unknown>;
            if (
              typeof p?.duration_minutes === "number" &&
              typeof p?.started_at === "string" &&
              typeof p?.session_type === "string"
            ) {
              lastPomodoroStart = {
                duration_minutes: p.duration_minutes,
                started_at: p.started_at,
                session_type: p.session_type as "pomodoro" | "short_break" | "long_break",
                user_id: String(p.user_id ?? ""),
              };
            }
          }
          opts.onMessage?.(msg);
        } catch {
          // ignore parse errors
        }
      };

      ws.onclose = () => {
        isConnected = false;
        opts.onClose?.();
        ws = null;
        if (reconnectAttempts < maxReconnectAttempts) {
          reconnectAttempts += 1;
          setTimeout(connect, reconnectDelay);
        }
      };

      ws.onerror = () => {
        // onclose will fire after onerror
      };
    } catch {
      isConnected = false;
    }
  }

  function connect() {
    if (!roomId || ws?.readyState === WebSocket.OPEN) return;

    fetch(`${API_BASE}/api/v1/auth/ws-token`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() as Promise<{ access_token: string }> : Promise.reject(new Error("ws-token failed"))))
      .then((data) => openWs(data.access_token))
      .catch(() => openWs(null));
  }

  function disconnect() {
    if (ws) {
      ws.close();
      ws = null;
    }
    isConnected = false;
  }

  function send(type: WSMessageType, payload: Record<string, unknown> = {}) {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }

  return {
    sendPomodoroStart: (p) => send("pomodoro_start", { ...p }),
    sendPomodoroReset: () => send("pomodoro_reset", {}),
    sendPomodoroPause: () => send("pomodoro_pause", {}),
    sendChatMessage: (content) => send("chat_message", { content }),
    sendPresencePing: () => send("presence_ping", {}),
    sendVoiceEvent: (type, payload) => send(type, payload),
    sendAISharedEvent: (type, payload) => send(type, payload),
    get onlineUserIds() {
      return onlineUserIds;
    },
    get lastPomodoroStart() {
      return lastPomodoroStart;
    },
    get isConnected() {
      return isConnected;
    },
    connect,
    disconnect,
  };
}
