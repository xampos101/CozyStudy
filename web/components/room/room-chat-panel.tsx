"use client";

import { useEffect, useState, useRef } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { getRoomChat, sendRoomChatMessage, type RoomChatMessage } from "@/lib/api";
import type { RoomChatMessagePayload } from "@/lib/use-room-ws";

interface RoomChatPanelProps {
  readonly roomId: string | undefined;
  readonly enabled?: boolean;
  readonly chatMessages: RoomChatMessagePayload[];
  readonly sendChatMessage: (content: string) => void;
  readonly isConnected: boolean;
}

export function RoomChatPanel({
  roomId,
  enabled = true,
  chatMessages,
  sendChatMessage,
  isConnected,
}: RoomChatPanelProps) {
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!roomId || !enabled) return;
    setLoading(true);
    getRoomChat(roomId, 50)
      .then((items) => setMessages(items))
      .catch(() => setMessages([]))
      .finally(() => setLoading(false));
  }, [roomId, enabled]);

  useEffect(() => {
    if (!chatMessages.length) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const newOnes = chatMessages
        .filter((m) => !seen.has(m.id))
        .map((m) => ({
          id: m.id,
          user_id: m.user_id,
          username: m.username,
          content: m.content,
          created_at: m.created_at,
        }));
      if (newOnes.length === 0) return prev;
      return [...prev, ...newOnes];
    });
  }, [chatMessages]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const content = input.trim();
    if (!content || !roomId || sending) return;
    setSending(true);
    setInput("");
    try {
      if (isConnected) {
        sendChatMessage(content);
      } else {
        const msg = await sendRoomChatMessage(roomId, content);
        setMessages((prev) => [...prev, msg]);
      }
    } finally {
      setSending(false);
    }
  }

  if (!roomId) return null;

  return (
    <div className="flex flex-col h-full min-h-[300px]">
      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
        {isConnected ? (
          <span className="size-2 rounded-full bg-tea-green" />
        ) : (
          <span className="size-2 rounded-full bg-muted" />
        )}
        <span>Room chat</span>
      </div>
      <ScrollArea className="flex-1 rounded-xl border border-rust-brown-200 bg-white/60 p-2">
        {loading && (
          <div className="py-4 text-center text-sm text-muted-foreground">
            Loading…
          </div>
        )}
        {!loading && messages.length === 0 && (
          <div className="py-8 text-center text-sm text-muted-foreground">
            No messages yet. Say hello!
          </div>
        )}
        {!loading && messages.length > 0 && (
          <div className="space-y-2">
            {messages.map((m) => (
              <div
                key={m.id}
                className="rounded-lg bg-soft-peach/60 px-3 py-2 text-sm"
              >
                <span className="font-medium text-rust-brown-800">
                  {m.username}
                </span>
                <span className="text-muted-foreground">: </span>
                <span className="text-rust-brown-950">{m.content}</span>
              </div>
            ))}
            <div ref={scrollRef} />
          </div>
        )}
      </ScrollArea>
      <form onSubmit={handleSend} className="mt-2 flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          maxLength={2000}
          className="flex-1"
          disabled={sending}
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Send message"
          disabled={sending || !input.trim()}
          className="shrink-0 rounded-xl"
        >
          <Send className="size-4" />
        </Button>
      </form>
    </div>
  );
}
