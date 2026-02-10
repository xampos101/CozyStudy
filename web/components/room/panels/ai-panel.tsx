"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, ExternalLink, Sparkles } from "lucide-react";
import { useIsDemoMode } from "@/lib/demo-context";
import { aiChat } from "@/lib/api";

interface AIPanelProps {
  roomId?: string;
}

export function AIPanel({ roomId }: AIPanelProps) {
  const isDemoMode = useIsDemoMode();
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ id: string; role: string; content: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || isDemoMode) return;
    
    const userMessage = prompt.trim();
    setPrompt("");
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: "user", content: userMessage },
    ]);
    
    setLoading(true);
    setError(null);
    
    try {
      const res = await aiChat({ 
        prompt: userMessage,
        chat_session_id: sessionId,
        room_id: roomId ?? null,
      });
      
      setSessionId(res.chat_session_id);
      setMessages((prev) => [
        ...prev,
        { id: `assistant-${Date.now()}`, role: "assistant", content: res.response },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get response");
      setMessages((prev) => prev.slice(0, -1)); // Remove optimistic user message
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4 shadow-xl">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Sparkles className="size-5 text-rust-brown-600" />
          AI Assistant
        </h2>
        <Link href="/ai-chat">
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs">
            <ExternalLink className="size-3" />
            Full Chat
          </Button>
        </Link>
      </div>
      
      {isDemoMode ? (
        <p className="text-sm text-rust-brown-950/70">
          Switch to Live mode to chat with the AI assistant.
        </p>
      ) : (
        <>
          <ScrollArea className="flex-1 mb-3">
            {messages.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                Ask me anything about your studies!
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  return (
                    <div key={msg.id} className={`flex gap-2 ${isUser ? "justify-end" : ""}`}>
                      {!isUser && (
                        <div className="relative size-4 flex-shrink-0 bg-white rounded-full p-0.5">
                          <Image
                            src="/assets/CozyStudy.png"
                            alt="AI"
                            fill
                            className="rounded-full object-contain"
                          />
                        </div>
                      )}
                      <div
                        className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${
                          isUser
                            ? "bg-rust-brown-700 text-white"
                            : "bg-muted text-foreground"
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })}
                {loading && (
                  <div className="flex gap-2">
                    <div className="relative size-4 flex-shrink-0 bg-white rounded-full p-0.5">
                      <Image
                        src="/assets/CozyStudy.png"
                        alt="AI"
                        fill
                        className="rounded-full object-contain"
                      />
                    </div>
                    <div className="bg-muted rounded-xl px-3 py-2">
                      <Loader2 className="size-4 animate-spin" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </ScrollArea>
          
          {error && (
            <p className="mb-2 text-xs text-destructive">{error}</p>
          )}
          
          <form onSubmit={handleSubmit} className="flex gap-2">
            <Input
              placeholder="Ask anything..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="rounded-xl flex-1"
              disabled={loading}
            />
            <Button
              type="submit"
              disabled={loading || !prompt.trim()}
              size="sm"
              className="rounded-xl"
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                "Send"
              )}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
