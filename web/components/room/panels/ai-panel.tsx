"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, ExternalLink, Sparkles, Upload, Mic, FileStack, ListChecks, Headphones, BookOpen, MessageCircle, Library, Download, Play, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import { useIsDemoMode } from "@/lib/demo-context";
import { useAuthModal } from "@/components/auth/auth-modal-provider";
import {
  generatePodcastAudio,
  generateRoomAIArtifact,
  generateRoomAudioOverview,
  saveRoomAIPodcast,
  deleteRoomAIArtifact,
  getRoomAIArtifact,
  listRoomAIArtifacts,
  listRoomAISources,
  roomAIChat,
  uploadRoomAISource,
  type RoomAIArtifact,
  type RoomFlashcardItem,
  type RoomAICitation,
  type RoomKnowledgeSource,
} from "@/lib/api";
import type { IncomingMessage } from "@/lib/ws-client";
import { ArtifactCard } from "./artifacts/artifact-card";
import { AudioArtifactPlayer } from "./artifacts/audio-artifact-player";
import { FlashcardsViewer } from "./artifacts/flashcards-viewer";
import { MarkdownContent } from "./artifacts/markdown-content";
import { QuizViewer } from "./artifacts/quiz-viewer";
import { StudyGuideViewer } from "./artifacts/study-guide-viewer";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
const AUDIO_FILE_RE = /\.(mp3|wav|ogg|m4a|aac|webm)$/i;
const POLLINATIONS_MD_RE = /^!\[([^\]]*)\]\((https:\/\/image\.pollinations\.ai\/prompt\/[^)\s]+)\)$/i;

interface AIPanelProps {
  roomId?: string;
  currentUserId?: string | null;
  aiSharedEvents?: IncomingMessage[];
  sendAISharedEvent?: (
    type: "ai_shared_message" | "ai_shared_typing" | "ai_shared_citations",
    payload: Record<string, unknown>
  ) => void;
}

interface RoomAIMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: RoomAICitation[];
  source?: "notebooklm" | "room_sources" | null;
}

type LibraryFilter = "all" | "audio_overview" | "podcast" | "flashcards" | "quiz" | "study-guide";

function renderMessageContent(content: string): React.ReactNode {
  const imageMatch = POLLINATIONS_MD_RE.exec(content.trim());
  if (imageMatch) {
    const alt = imageMatch[1] || "Generated image";
    const src = imageMatch[2];
    return <img src={src} alt={alt} className="max-h-64 w-full rounded-lg object-cover" loading="lazy" />;
  }
  return <MarkdownContent content={content} className="whitespace-pre-wrap text-sm" />;
}

export function AIPanel({
  roomId,
  currentUserId = null,
  aiSharedEvents = [],
  sendAISharedEvent = () => {},
}: Readonly<AIPanelProps>) {
  const isDemoMode = useIsDemoMode();
  const { openAuthModal } = useAuthModal();
  const showLoginGate = currentUserId !== undefined && !currentUserId && !isDemoMode;
  const [prompt, setPrompt] = useState("");
  const [scope, setScope] = useState<"shared" | "personal">("shared");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<RoomAIMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [sources, setSources] = useState<RoomKnowledgeSource[]>([]);
  const [artifacts, setArtifacts] = useState<RoomAIArtifact[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [libraryCollapsed, setLibraryCollapsed] = useState(false);
  const [expandedArtifactIds, setExpandedArtifactIds] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState(false);
  const [artifactLoading, setArtifactLoading] = useState<null | "study-guide" | "flashcards" | "quiz" | "audio" | "podcast">(null);
  const [podcastStep, setPodcastStep] = useState<"idle" | "script" | "audio">("idle");
  const fileRef = useRef<HTMLInputElement>(null);
  const processedWsCountRef = useRef(0);
  const localEchoIdsRef = useRef<Set<string>>(new Set());

  const refreshMeta = useCallback(async () => {
    if (!roomId || isDemoMode) return;
    const [src, art] = await Promise.all([listRoomAISources(roomId), listRoomAIArtifacts(roomId)]);
    setSources(src);
    setArtifacts(art);
  }, [roomId, isDemoMode]);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    const start = processedWsCountRef.current;
    const nextEvents = aiSharedEvents.slice(start);
    for (const evt of nextEvents) {
      if (evt.type !== "ai_shared_message") continue;
      const payload = evt.payload as Record<string, unknown>;
      if (payload.scope !== "shared") continue;
      const localEchoId = payload.local_echo_id;
      if (typeof localEchoId === "string" && localEchoIdsRef.current.has(localEchoId)) {
        continue;
      }
      const answer = payload.answer;
      const citations = payload.citations;
      const source = payload.source as "notebooklm" | "room_sources" | undefined;
      if (typeof answer !== "string") continue;
      setMessages((prev) => [
        ...prev,
        {
          id: `ws-${Date.now()}-${prev.length}`,
          role: "assistant",
          content: answer,
          citations: Array.isArray(citations) ? (citations as RoomAICitation[]) : [],
          source,
        },
      ]);
    }
    processedWsCountRef.current = aiSharedEvents.length;
  }, [aiSharedEvents]);

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!prompt.trim() || isDemoMode || !roomId) return;
    if (showLoginGate) return;

    const userMessage = prompt.trim();
    setPrompt("");
    setMessages((prev) => [...prev, { id: `user-${Date.now()}`, role: "user", content: userMessage }]);
    setLoading(true);
    setError(null);

    try {
      const res = await roomAIChat({
        room_id: roomId,
        question: userMessage,
        scope,
        thread_id: threadId,
      });
      setThreadId(res.thread_id);
      if (scope === "shared") {
        const localEchoId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        localEchoIdsRef.current.add(localEchoId);
        sendAISharedEvent("ai_shared_message", {
          answer: res.answer,
          citations: res.citations,
          thread_id: res.thread_id,
          scope: "shared",
          local_echo_id: localEchoId,
          source: res.source ?? undefined,
        });
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: res.answer,
          citations: res.citations,
          source: res.source ?? undefined,
        },
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to get response";
      if (message.includes("Authentication required")) {
        setError("Session expired or you are not logged in. Please log in again.");
        setMessages((prev) => prev.slice(0, -1));
      } else {
        setError(message);
        // Show 503 / LlamaNotebook unavailable in chat so the user sees it in the thread
        const isUnavailable = message.includes("unavailable") || message.includes("503");
        if (isUnavailable) {
          setMessages((prev) => [
            ...prev,
            {
              id: `assistant-${Date.now()}`,
              role: "assistant",
              content: message,
              citations: undefined,
            },
          ]);
        } else {
          setMessages((prev) => prev.slice(0, -1));
        }
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(file: File) {
    if (!roomId) return;
    setUploading(true);
    setError(null);
    try {
      await uploadRoomAISource(roomId, file);
      await refreshMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload source");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleArtifact(type: "study-guide" | "flashcards" | "quiz") {
    if (!roomId || !prompt.trim()) return;
    setArtifactLoading(type);
    try {
      await generateRoomAIArtifact({
        room_id: roomId,
        artifact_type: type,
        question: prompt.trim(),
        scope,
        thread_id: threadId,
      });
      await refreshMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate artifact");
    } finally {
      setArtifactLoading(null);
    }
  }

  async function handleAudioOverview() {
    if (!roomId || !prompt.trim()) return;
    setArtifactLoading("audio");
    try {
      const artifact = await generateRoomAudioOverview({
        room_id: roomId,
        question: prompt.trim(),
        scope,
        thread_id: threadId,
      });
      setArtifacts((prev) => [artifact, ...prev]);
      if (artifact.audio_file_path && AUDIO_FILE_RE.test(artifact.audio_file_path)) {
        const audioUrl = `${API_BASE}/uploads/${artifact.audio_file_path.replace(/^\/+/, "")}`;
        const player = new Audio(audioUrl);
        await player.play();
        return;
      }
      // Fallback: use podcast TTS (edge-tts multilingual voices) instead of browser SpeechSynthesis
      const text = artifact.content_markdown?.trim();
      if (text) {
        const blob = await generatePodcastAudio(text);
        const url = URL.createObjectURL(blob);
        const player = new Audio(url);
        player.onended = () => URL.revokeObjectURL(url);
        await player.play();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate audio overview");
    } finally {
      setArtifactLoading(null);
    }
  }

  async function handlePodcast() {
    if (!roomId || !prompt.trim()) return;
    setArtifactLoading("podcast");
    setPodcastStep("script");
    setError(null);
    try {
      const overview = await generateRoomAudioOverview({
        room_id: roomId,
        question: prompt.trim(),
        scope,
        thread_id: threadId,
        audio_style: "podcast",
      });
      const script = overview.content_markdown?.trim() ?? "";
      if (!script) {
        setError("No script generated. Try a different topic.");
        return;
      }
      setPodcastStep("audio");
      const podcastArtifact = await saveRoomAIPodcast({
        room_id: roomId,
        script,
        title: `Podcast - ${prompt.trim().slice(0, 50)}`,
      });
      setArtifacts((prev) => [podcastArtifact, ...prev]);
      const audioPath = podcastArtifact.audio_file_path?.replace(/^\/+/, "");
      if (audioPath) {
        const url = `${API_BASE}/uploads/${audioPath}`;
        const player = new Audio(url);
        await player.play();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate podcast");
    } finally {
      setArtifactLoading(null);
      setPodcastStep("idle");
    }
  }

  async function handleOpenArtifact(artifactId: string) {
    if (!roomId) return;
    try {
      const detail = await getRoomAIArtifact(roomId, artifactId);
      setArtifacts((prev) => prev.map((a) => (a.id === detail.id ? detail : a)));
      setExpandedArtifactIds((prev) => ({ ...prev, [artifactId]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load artifact");
    }
  }

  async function handleDeleteArtifact(artifactId: string) {
    if (!roomId) return;
    try {
      await deleteRoomAIArtifact(roomId, artifactId);
      setArtifacts((prev) => prev.filter((a) => a.id !== artifactId));
      setExpandedArtifactIds((prev) => {
        const next = { ...prev };
        delete next[artifactId];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete artifact");
    }
  }

  function toggleExpanded(artifactId: string) {
    setExpandedArtifactIds((prev) => ({ ...prev, [artifactId]: !prev[artifactId] }));
  }

  function downloadAudio(a: RoomAIArtifact) {
    if (!a.audio_file_path) return;
    const href = `${API_BASE}/uploads/${a.audio_file_path.replace(/^\/+/, "")}`;
    const link = document.createElement("a");
    link.href = href;
    link.download = `${a.title || "audio-overview"}.mp3`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const latestArtifacts = useMemo(() => artifacts.slice(0, 8), [artifacts]);
  const filteredArtifacts = useMemo(() => {
    if (libraryFilter === "all") return latestArtifacts;
    return latestArtifacts.filter((a) => a.artifact_type === libraryFilter);
  }, [libraryFilter, latestArtifacts]);
  const isArtifactBusy = artifactLoading !== null;
  const noSourcesForAudio = sources.length === 0;
  const audioDisabledReason = noSourcesForAudio
    ? "Upload notes/PDFs first to generate audio."
    : "Single-voice audio overview";
  const podcastDisabledReason = noSourcesForAudio
    ? "Upload notes/PDFs first to generate podcast audio."
    : "Two-host podcast (multilingual voices)";
  let sourceCountLabel = "No sources yet";
  if (sources.length > 0) {
    sourceCountLabel = `${sources.length} source${sources.length === 1 ? "" : "s"}`;
  }
  let podcastButtonLabel = "Podcast (2 hosts)";
  if (artifactLoading === "podcast") {
    podcastButtonLabel = podcastStep === "script" ? "Preparing..." : "Generating...";
  }

  const artifactTypeLabel: Record<string, string> = {
    "study-guide": "Study guide",
    flashcards: "Flashcards",
    quiz: "Quiz",
    audio_overview: "Audio overview",
    podcast: "Podcast",
  };

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4 shadow-xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="size-5 text-rust-brown-600" aria-hidden />
          Room AI
        </h2>
        <Link href="/ai-chat">
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" aria-label="Open full AI chat">
            <ExternalLink className="size-3" />
            Full Chat
          </Button>
        </Link>
      </div>

      {isDemoMode ? (
        <p className="text-sm text-rust-brown-950/70">Switch to Live mode to use room-grounded AI.</p>
      ) : showLoginGate ? (
        <div className="rounded-xl border border-rust-brown-200 bg-soft-peach-100/80 p-4 text-center">
          <p className="mb-3 text-sm text-rust-brown-800">Log in to use Room AI.</p>
          <Button type="button" variant="default" size="sm" className="rounded-xl" onClick={() => openAuthModal("login")}>
            Log in
          </Button>
        </div>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Sources — NotebookLM-style */}
          <section className="mb-5" aria-labelledby="sources-heading">
            <h3 id="sources-heading" className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-rust-brown-600">
              <BookOpen className="size-3.5" aria-hidden />
              Sources
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || !roomId}
                className="gap-1.5 rounded-xl"
                aria-label="Upload source"
              >
                {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                Add PDF or note
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.txt,.md"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                }}
              />
              <span className="text-sm text-muted-foreground">{sourceCountLabel}</span>
            </div>
            {sources.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">Upload notes or PDFs so the AI can answer from them.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {sources.map((s) => (
                  <li
                    key={s.id}
                    className="rounded-lg border border-rust-brown-200 bg-white/60 px-2 py-1 text-sm font-medium text-rust-brown-800"
                    title={s.title}
                  >
                    <span className="truncate max-w-[140px] inline-block align-bottom">{s.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Chat — messages only; input is in sticky bottom bar */}
          <section className="mb-5" aria-labelledby="chat-heading">
            <h3 id="chat-heading" className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-rust-brown-600">
              <MessageCircle className="size-3.5" aria-hidden />
              Chat
            </h3>
            <div className="mb-2 flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={scope === "shared" ? "default" : "outline"}
                onClick={() => { setScope("shared"); setThreadId(null); setMessages([]); }}
                className="rounded-lg text-sm"
              >
                Shared
              </Button>
              <Button
                type="button"
                size="sm"
                variant={scope === "personal" ? "default" : "outline"}
                onClick={() => { setScope("personal"); setThreadId(null); setMessages([]); }}
                className="rounded-lg text-sm"
              >
                Personal
              </Button>
            </div>
            <div className="mb-3 min-h-[120px]">
              <ScrollArea className="max-h-[280px]">
              {messages.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground leading-relaxed">
                  Ask anything from your sources. Answers include citations.
                </div>
              ) : (
                <div className="space-y-3 pr-2">
                  {messages.map((msg) => {
                    const isUser = msg.role === "user";
                    return (
                      <div key={msg.id} className={`flex gap-2 ${isUser ? "justify-end" : ""}`}>
                        {!isUser && (
                          <div className="relative size-5 flex-shrink-0 rounded-full bg-white p-0.5">
                            <Image src="/assets/CozyStudy.png" alt="" fill className="rounded-full object-contain" />
                          </div>
                        )}
                        <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${isUser ? "bg-rust-brown-700 text-white" : "bg-muted text-foreground"}`}>
                          {msg.role === "assistant" && msg.source === "room_sources" && (
                            <p className="mb-2 text-xs font-medium text-muted-foreground">
                              Απάντηση από τις πηγές του room (LlamaNotebook μη διαθέσιμο).
                            </p>
                          )}
                          {renderMessageContent(msg.content)}
                          {msg.role === "assistant" && msg.citations && msg.citations.length > 0 && (
                            <details className="mt-2">
                              <summary className="cursor-pointer list-none text-xs font-medium text-rust-brown-700 flex items-center gap-1 [&::-webkit-details-marker]:hidden">
                                Sources ({msg.citations.length})
                              </summary>
                              <ul className="mt-2 space-y-1 text-xs text-rust-brown-800/90 leading-relaxed">
                                {msg.citations.map((c, idx) => (
                                  <li key={`${msg.id}-c-${idx}`} className="rounded-md border border-rust-brown-200 bg-white/70 p-1.5">
                                    <div className="font-medium">
                                      [{idx + 1}] {c.title}
                                      {c.page_number === null ? "" : ` · p.${c.page_number}`} · chunk {c.chunk_index}
                                    </div>
                                    <div className="line-clamp-2">
                                      <MarkdownContent content={c.quote} className="inline" />
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {loading && (
                    <div className="flex gap-2">
                      <div className="relative size-5 flex-shrink-0 rounded-full bg-white p-0.5">
                        <Image src="/assets/CozyStudy.png" alt="" fill className="rounded-full object-contain" />
                      </div>
                      <div className="rounded-xl bg-muted px-3 py-2">
                        <Loader2 className="size-4 animate-spin" />
                      </div>
                    </div>
                  )}
                </div>
              )}
              </ScrollArea>
            </div>
          </section>

              {error && (
            <div className="mb-2 flex flex-col gap-2" role="alert">
              <p className="text-sm text-destructive">{error}</p>
              {(error.includes("Session expired") || error.includes("Authentication required")) && (
                <Button type="button" variant="outline" size="sm" className="w-fit rounded-xl" onClick={() => openAuthModal("login")}>
                  Log in again
                </Button>
              )}
            </div>
          )}

          {/* Create from sources — NotebookLM-style */}
          <section className="mb-5" aria-labelledby="create-heading">
            <h3 id="create-heading" className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-rust-brown-600">
              <FileStack className="size-3.5" aria-hidden />
              Create from sources
            </h3>
            <p className="mb-2 text-sm text-muted-foreground leading-relaxed">Enter a topic in the chat input, then pick an action:</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleArtifact("study-guide")}
                disabled={isArtifactBusy || !prompt.trim()}
                className="gap-1.5 rounded-xl"
              >
                <FileStack className="size-3.5" />
                Study guide
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleArtifact("flashcards")}
                disabled={isArtifactBusy || !prompt.trim()}
                className="gap-1.5 rounded-xl"
              >
                <ListChecks className="size-3.5" />
                Flashcards
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleArtifact("quiz")}
                disabled={isArtifactBusy || !prompt.trim()}
                className="gap-1.5 rounded-xl"
              >
                <ListChecks className="size-3.5" />
                Quiz
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleAudioOverview()}
                disabled={isArtifactBusy || !prompt.trim() || noSourcesForAudio}
                className="gap-1.5 rounded-xl"
                title={audioDisabledReason}
              >
                {artifactLoading === "audio" ? <Loader2 className="size-3.5 animate-spin" /> : <Mic className="size-3.5" />}
                Audio
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handlePodcast()}
                disabled={isArtifactBusy || !prompt.trim() || noSourcesForAudio}
                className="gap-1.5 rounded-xl"
                title={podcastDisabledReason}
              >
                {artifactLoading === "podcast" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Headphones className="size-3.5" />
                )}
                {podcastButtonLabel}
              </Button>
            </div>
            {noSourcesForAudio && (
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                Add at least one source first to enable Audio and Podcast generation.
              </p>
            )}
          </section>

          {/* Your library — collapsible to save space */}
          <section className="mt-4 mb-5 min-h-0" aria-labelledby="library-heading">
            <button
              type="button"
              id="library-heading"
              onClick={() => setLibraryCollapsed((c) => !c)}
              className="mb-2 flex w-full items-center justify-between gap-2 text-left text-sm font-semibold uppercase tracking-wide text-rust-brown-600 hover:text-rust-brown-800"
              aria-expanded={!libraryCollapsed}
            >
              <span className="flex items-center gap-2">
                <Library className="size-3.5" aria-hidden />
                Your library
                {!libraryCollapsed && filteredArtifacts.length > 0 && (
                  <span className="normal-case font-normal text-muted-foreground">({filteredArtifacts.length})</span>
                )}
              </span>
              {libraryCollapsed ? (
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              ) : (
                <ChevronDown className="size-4 shrink-0" aria-hidden />
              )}
            </button>
            {!libraryCollapsed && (
            <>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {([
                ["all", "All"],
                ["audio_overview", "Audio"],
                ["podcast", "Podcast"],
                ["flashcards", "Flashcards"],
                ["quiz", "Quiz"],
                ["study-guide", "Study guide"],
              ] as const).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={libraryFilter === value ? "default" : "outline"}
                  className="h-7 rounded-lg px-2 text-sm"
                  onClick={() => setLibraryFilter(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
            {filteredArtifacts.length === 0 ? (
              <p className="text-sm text-muted-foreground leading-relaxed">Generated guides, flashcards, quizzes and audio will appear here.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-auto rounded-xl border border-rust-brown-200 bg-white/60 p-2">
                {filteredArtifacts.map((a) => {
                  const expanded = Boolean(expandedArtifactIds[a.id]);
                  const subtitle = `${artifactTypeLabel[a.artifact_type] ?? a.artifact_type} · ${new Date(a.created_at).toLocaleString()}`;
                  const audioSrc = a.audio_file_path
                    ? `${API_BASE}/uploads/${a.audio_file_path.replace(/^\/+/, "")}`
                    : null;
                  const flashcards = Array.isArray(a.content_json?.flashcards)
                    ? (a.content_json.flashcards.filter((x): x is RoomFlashcardItem => {
                        if (!x || typeof x !== "object") return false;
                        const maybe = x as Partial<RoomFlashcardItem>;
                        return typeof maybe.question === "string" && typeof maybe.answer === "string";
                      }))
                    : [];

                  return (
                    <ArtifactCard
                      key={a.id}
                      title={a.title}
                      subtitle={subtitle}
                      expanded={expanded}
                      onToggle={() => toggleExpanded(a.id)}
                      actions={
                        <>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            onClick={() => void handleOpenArtifact(a.id)}
                            title="Open"
                            aria-label="Open artifact"
                          >
                            <Play className="size-3.5" />
                          </Button>
                          {a.audio_file_path ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              onClick={() => downloadAudio(a)}
                              title="Download audio"
                              aria-label="Download audio"
                            >
                              <Download className="size-3.5" />
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-7 text-destructive hover:text-destructive"
                            onClick={() => void handleDeleteArtifact(a.id)}
                            title="Delete artifact"
                            aria-label="Delete artifact"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </>
                      }
                    >
                      {(a.artifact_type === "audio_overview" || a.artifact_type === "podcast") && audioSrc ? (
                        <AudioArtifactPlayer artifactId={a.id} src={audioSrc} script={a.content_markdown} />
                      ) : null}
                      {a.artifact_type === "flashcards" ? (
                        <FlashcardsViewer
                          flashcards={flashcards}
                          rawMarkdown={flashcards.length === 0 ? a.content_markdown ?? null : undefined}
                        />
                      ) : null}
                      {a.artifact_type === "quiz" && a.content_markdown ? (
                        <QuizViewer markdown={a.content_markdown} />
                      ) : null}
                      {a.artifact_type === "study-guide" && a.content_markdown ? (
                        <StudyGuideViewer markdown={a.content_markdown} />
                      ) : null}
                      {a.artifact_type !== "audio_overview" &&
                      a.artifact_type !== "podcast" &&
                      a.artifact_type !== "flashcards" &&
                      a.artifact_type !== "quiz" &&
                      a.artifact_type !== "study-guide" ? (
                        <p className="text-sm text-muted-foreground">No renderer available for this artifact type yet.</p>
                      ) : null}
                    </ArtifactCard>
                  );
                })}
              </div>
            )}
            </>
            )}
          </section>
            </div>
            <div className="shrink-0 border-t border-rust-brown-200 bg-soft-peach-50/80 pt-3">
              <form onSubmit={handleSubmit} className="flex gap-2">
                <Input
                  placeholder="Ask from your sources..."
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="rounded-xl flex-1"
                  disabled={loading}
                  aria-label="Message"
                />
                <Button type="submit" disabled={loading || !prompt.trim()} size="sm" className="rounded-xl shrink-0" aria-label="Send">
                  {loading ? <Loader2 className="size-4 animate-spin" /> : "Send"}
                </Button>
              </form>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
