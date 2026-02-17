"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast";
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
  BookOpen,
  ChevronRight,
} from "lucide-react";
import {
  listChatSessions,
  listChatMessages,
  listChatAttachments,
  deleteChatSession,
  aiChat,
  uploadChatAttachment,
  type AIChatSession,
  type AIChatMessage,
  type AIChatAttachment,
  type AIChatCitation,
} from "@/lib/api";
import { formatDistanceToNow } from "date-fns";

const POLLINATIONS_MD_RE = /^!\[([^\]]*)\]\((https:\/\/image\.pollinations\.ai\/prompt\/[^)\s]+)\)$/i;

function renderMessageContent(content: string): React.ReactNode {
  const imageMatch = POLLINATIONS_MD_RE.exec(content.trim());
  if (imageMatch) {
    const alt = imageMatch[1] || "Generated image";
    const src = imageMatch[2];
    return <img src={src} alt={alt} className="max-h-80 w-full rounded-lg object-cover" loading="lazy" />;
  }
  return <span className="whitespace-pre-wrap">{content}</span>;
}

export default function AIChat() {
  const [sessions, setSessions] = useState<AIChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [autoSaveNotes, setAutoSaveNotes] = useState(false);
  const [lastSavedNoteId, setLastSavedNoteId] = useState<string | null>(null);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [attachments, setAttachments] = useState<AIChatAttachment[]>([]);
  const { showToast } = useToast();

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      const data = await listChatSessions();
      setSessions(data.items);
      setActiveSession((prev) => prev ?? data.items[0]?.id ?? null);
    } catch (error) {
      console.error("Failed to load sessions:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (sessionId: string) => {
    try {
      const data = await listChatMessages(sessionId);
      setMessages(data.items);
    } catch (error) {
      console.error("Failed to load messages:", error);
    }
  }, []);

  const loadAttachments = useCallback(async (sessionId: string) => {
    try {
      const data = await listChatAttachments(sessionId);
      setAttachments(data.items);
    } catch (error) {
      console.error("Failed to load attachments:", error);
      setAttachments([]);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (activeSession) {
      loadMessages(activeSession);
      loadAttachments(activeSession);
    } else {
      setAttachments([]);
    }
  }, [activeSession, loadMessages, loadAttachments]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const checkNearBottom = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setIsNearBottom(distanceFromBottom < 80);
    };

    el.addEventListener("scroll", checkNearBottom);
    checkNearBottom();

    return () => el.removeEventListener("scroll", checkNearBottom);
  }, []);

  useEffect(() => {
    if (!isNearBottom) return;
    const id = requestAnimationFrame(() => {
      scrollToBottom();
    });
    return () => cancelAnimationFrame(id);
  }, [messages, isNearBottom]);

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
      const message =
        error instanceof Error
          ? error.message
          : "Failed to send message. Please try again.";
      showToast(message, "error");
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
      if (activeSession) loadAttachments(activeSession);
      showToast("Attachment uploaded successfully.", "success");
    } catch (error) {
      console.error("Upload failed:", error);
      showToast("Attachment upload failed.", "error");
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
    setDeleteSubmitting(true);
    try {
      await deleteChatSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      showToast("Chat session deleted.", "success");
      
      if (activeSession === sessionId) {
        const remaining = sessions.filter((s) => s.id !== sessionId);
        setActiveSession(remaining[0]?.id || null);
      }
    } catch (error) {
      console.error("Failed to delete session:", error);
      showToast("Failed to delete chat session.", "error");
    } finally {
      setDeleteSubmitting(false);
      setPendingDeleteSessionId(null);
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
                    aria-label="Delete chat session"
                    className="size-6 opacity-0 group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDeleteSessionId(session.id);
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

        {/* Sources (NotebookLM-style) */}
        {activeSession && attachments.length > 0 && (
          <div className="px-4 py-2 border-b bg-muted/40">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <BookOpen className="size-3.5" aria-hidden />
              Sources
            </h3>
            <ul className="flex flex-wrap gap-2">
              {attachments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                >
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate max-w-[180px]" title={a.file_name}>
                    {a.file_name}
                  </span>
                  {a.is_indexed && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                      Indexed
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-4">
              <Sparkles className="size-12 text-rust-brown-500 mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                Welcome to CozyStudy AI
              </h3>
              <p className="text-sm text-muted-foreground max-w-md">
                Add sources (PDFs) with the attachment button, then ask questions,
                get summaries, study roadmaps, or to-do lists. Answers can cite your sources.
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
                      <div className="text-sm">{renderMessageContent(msg.content)}</div>
                      {!isUser && msg.citations_json && msg.citations_json.length > 0 && (
                        <details className="mt-2">
                          <summary className="cursor-pointer list-none text-xs font-medium opacity-80 flex items-center gap-1 [&::-webkit-details-marker]:hidden">
                            <ChevronRight className="size-3.5 details-arrow" />
                            Sources
                          </summary>
                          <ul className="mt-2 space-y-1.5 border-t border-border/50 pt-2 text-xs">
                            {msg.citations_json.map((c, idx) => (
                              <li key={`${msg.id}-src-${idx}`} className="rounded border bg-background/60 p-2">
                                {c.title != null && <div className="font-medium">{c.title}</div>}
                                {c.quote != null && <div className="mt-0.5 line-clamp-2 text-muted-foreground">{c.quote}</div>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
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

        {/* Quick Actions (NotebookLM-style: Create from sources) */}
        {activeSession && (
          <div className="px-4 py-2 border-t">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Create from sources
            </p>
            <div className="flex flex-wrap gap-2">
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
              aria-label="Upload attachment"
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
              aria-label="Send message"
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
      <ConfirmationDialog
        open={pendingDeleteSessionId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteSessionId(null);
        }}
        title="Delete chat session"
        description="Are you sure you want to delete this chat session?"
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={() => {
          if (pendingDeleteSessionId) {
            void handleDeleteSession(pendingDeleteSessionId);
          }
        }}
      />
    </div>
  );
}
