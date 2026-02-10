"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  MessageCircle,
  Send,
  Loader2,
  Plus,
  Trash2,
  Sparkles,
  FileText,
  ListTodo,
  Map,
  Paperclip,
} from "lucide-react";
import {
  listChatSessions,
  listChatMessages,
  deleteChatSession,
  aiChat,
  uploadChatAttachment,
  type AIChatSession,
  type AIChatMessage,
} from "@/lib/api";
import { formatDistanceToNow } from "date-fns";

export default function AIChat() {
  const [sessions, setSessions] = useState<AIChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [autoSaveNotes, setAutoSaveNotes] = useState(false);
  const [lastSavedNoteId, setLastSavedNoteId] = useState<string | null>(null);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    if (activeSession) {
      loadMessages(activeSession);
    }
  }, [activeSession]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      scrollToBottom();
    });
    return () => cancelAnimationFrame(id);
  }, [messages]);

  async function loadSessions() {
    try {
      setLoading(true);
      const data = await listChatSessions();
      setSessions(data.items);
      if (data.items.length > 0 && !activeSession) {
        setActiveSession(data.items[0].id);
      }
    } catch (error) {
      console.error("Failed to load sessions:", error);
    } finally {
      setLoading(false);
    }
  }

  async function loadMessages(sessionId: string) {
    try {
      const data = await listChatMessages(sessionId);
      setMessages(data.items);
    } catch (error) {
      console.error("Failed to load messages:", error);
    }
  }

  async function handleSend(action: string = "chat", explicitPrompt?: string) {
    const nextPrompt = (explicitPrompt ?? input).trim();
    if (!nextPrompt || sending) return;

    setSending(true);
    const userMessage = nextPrompt;
    setInput("");

    try {
      // Optimistically add user message
      const tempUserMsg: AIChatMessage = {
        id: `temp-${Date.now()}`,
        session_id: activeSession || "",
        role: "user",
        content: userMessage,
        created_at: new Date().toISOString(),
        tokens_used: null,
      };
      setMessages((prev) => [...prev, tempUserMsg]);

      const response = await aiChat({
        prompt: userMessage,
        chat_session_id: activeSession || undefined,
        action: action as "chat" | "summarize" | "roadmap" | "create_todos",
        auto_save_note: autoSaveNotes,
      });
      setLastSavedNoteId(response.note_id ?? null);

      // Refresh messages to get actual IDs and assistant response
      await loadMessages(response.chat_session_id);

      // If new session, refresh session list
      if (!activeSession) {
        setActiveSession(response.chat_session_id);
        await loadSessions();
      }
    } catch (error) {
      console.error("Failed to send message:", error);
      setMessages((prev) => prev.slice(0, -1)); // Remove optimistic message
    } finally {
      setSending(false);
    }
  }

  async function handleUploadClick() {
    if (!activeSession) return;
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files?.length || !activeSession) return;
    
    const file = e.target.files[0];
    setUploadingFile(true);
    
    try {
      const attachment = await uploadChatAttachment(activeSession, file);
      
      // Add system message about attachment
      const attachMsg: AIChatMessage = {
        id: `att-${Date.now()}`,
        session_id: activeSession,
        role: "assistant",
        content: `📎 Uploaded: ${attachment.file_name}`,
        created_at: new Date().toISOString(),
        tokens_used: null,
      };
      setMessages((prev) => [...prev, attachMsg]);
    } catch (error) {
      console.error("Upload failed:", error);
    } finally {
      setUploadingFile(false);
      if (e.target) e.target.value = "";
    }
  }

  async function handleNewChat() {
    setActiveSession(null);
    setMessages([]);
    setLastSavedNoteId(null);
  }

  async function handleDeleteSession(sessionId: string) {
    if (!confirm("Delete this chat session?")) return;
    
    try {
      await deleteChatSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      
      if (activeSession === sessionId) {
        const remaining = sessions.filter((s) => s.id !== sessionId);
        setActiveSession(remaining[0]?.id || null);
      }
    } catch (error) {
      console.error("Failed to delete session:", error);
    }
  }

  function scrollToBottom() {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }

  return (
    <div className="container mx-auto flex h-[calc(100vh-80px)] gap-4 py-4">
      {/* Sessions Sidebar */}
      <Card className="w-80 flex flex-col">
        <div className="p-4 border-b">
          <Button
            onClick={handleNewChat}
            className="w-full rounded-xl gap-2"
            variant="default"
          >
            <Plus className="size-4" />
            New Chat
          </Button>
        </div>
        
        <ScrollArea className="flex-1 p-2">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="size-6 animate-spin text-rust-brown-500" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              No chats yet
            </p>
          ) : (
            <div className="space-y-1">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className={`group relative flex items-center gap-2 rounded-lg p-3 cursor-pointer transition-colors ${
                    activeSession === session.id
                      ? "bg-soft-peach"
                      : "hover:bg-muted"
                  }`}
                  onClick={() => setActiveSession(session.id)}
                >
                  <MessageCircle className="size-4 text-rust-brown-600 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {session.title || "New Chat"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(session.last_message_at), {
                        addSuffix: true,
                      })}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 opacity-0 group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSession(session.id);
                    }}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </Card>

      {/* Chat Area */}
      <Card className="flex-1 flex flex-col">
        {/* Header */}
        <div className="p-4 border-b flex items-center gap-2">
          <div className="relative size-7 bg-white rounded-full p-0.5">
            <Image
              src="/assets/CozyStudy.png"
              alt="CozyStudy AI"
              fill
              className="rounded-full object-contain"
            />
          </div>
          <div>
            <h2 className="font-semibold">CozyStudy AI</h2>
            <p className="text-xs text-muted-foreground">
              Your study assistant
            </p>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-4">
              <Sparkles className="size-12 text-rust-brown-500 mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                Welcome to CozyStudy AI
              </h3>
              <p className="text-sm text-muted-foreground max-w-md">
                Upload PDFs, ask questions, get summaries, create study roadmaps,
                or generate to-do lists. I&apos;m here to help you learn!
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? "justify-end" : ""}`}
                  >
                    {!isUser && (
                      <div className="relative size-5 flex-shrink-0 bg-white rounded-full p-0.5">
                        <Image
                          src="/assets/CozyStudy.png"
                          alt="AI"
                          fill
                          className="rounded-full object-contain"
                        />
                      </div>
                    )}
                    <div
                      className={`max-w-[70%] rounded-2xl px-4 py-2 ${
                        isUser
                          ? "bg-rust-brown-700 text-white"
                          : "bg-muted text-foreground"
                      }`}
                    >
                      <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                      <p className="text-xs opacity-70 mt-1">
                        {formatDistanceToNow(new Date(msg.created_at), {
                          addSuffix: true,
                        })}
                      </p>
                    </div>
                  </div>
                );
              })}
              {sending && (
                <div className="flex gap-3">
                  <div className="relative size-5 flex-shrink-0 bg-white rounded-full p-0.5">
                    <Image
                      src="/assets/CozyStudy.png"
                      alt="AI"
                      fill
                      className="rounded-full object-contain"
                    />
                  </div>
                  <div className="bg-muted rounded-2xl px-4 py-2">
                    <Loader2 className="size-4 animate-spin" />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        {activeSession && (
          <div className="px-4 py-2 border-t flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                handleSend("summarize", "Summarize all the content we've discussed");
              }}
              className="gap-2 rounded-xl"
            >
              <FileText className="size-3" />
              Summarize
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                handleSend("roadmap", "Create a study roadmap based on the content");
              }}
              className="gap-2 rounded-xl"
            >
              <Map className="size-3" />
              Roadmap
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                handleSend(
                  "create_todos",
                  "Generate a to-do list for studying this material"
                );
              }}
              className="gap-2 rounded-xl"
            >
              <ListTodo className="size-3" />
              To-Do List
            </Button>
          </div>
        )}

        {/* Input */}
        <div className="p-4 border-t">
          {lastSavedNoteId && (
            <div className="mb-2 text-xs text-emerald-700">
              AI summary note saved. You can find it in your Notes panel.
            </div>
          )}
          <label className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={autoSaveNotes}
              onChange={(e) => setAutoSaveNotes(e.target.checked)}
            />
            Auto-save AI summaries as notes
          </label>
          <div className="flex gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              variant="outline"
              size="icon"
              onClick={handleUploadClick}
              disabled={!activeSession || uploadingFile}
              className="rounded-xl"
            >
              {uploadingFile ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Paperclip className="size-4" />
              )}
            </Button>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Ask anything..."
              className="rounded-xl"
              disabled={sending}
            />
            <Button
              onClick={() => handleSend()}
              disabled={!input.trim() || sending}
              className="rounded-xl"
              size="icon"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
