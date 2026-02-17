"use client";

import { useState } from "react";
import { ListTodo, Music, Bot, FileText, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TasksPanel } from "./panels/tasks-panel";
import { SpotifyPanel } from "./panels/spotify-panel";
import { AIPanel } from "./panels/ai-panel";
import { NotesPanel } from "./panels/notes-panel";
import { RoomChatPanel } from "./room-chat-panel";
import type { RoomChatMessagePayload } from "@/lib/use-room-ws";
import type { IncomingMessage } from "@/lib/ws-client";
import { cn } from "@/lib/utils";

type PanelId = "tasks" | "spotify" | "ai" | "notes" | "chat" | null;

const panels: { id: Exclude<PanelId, null>; label: string; icon: React.ReactNode }[] = [
  { id: "tasks", label: "Tasks", icon: <ListTodo className="size-5" /> },
  { id: "spotify", label: "Spotify", icon: <Music className="size-5" /> },
  { id: "ai", label: "AI Assistant", icon: <Bot className="size-5" /> },
  { id: "notes", label: "Notes", icon: <FileText className="size-5" /> },
  { id: "chat", label: "Chat", icon: <MessageCircle className="size-5" /> },
];

interface RoomSidebarProps {
  readonly roomId?: string;
  readonly currentUserId?: string | null;
  readonly chatMessages?: RoomChatMessagePayload[];
  readonly sendChatMessage?: (content: string) => void;
  readonly aiSharedEvents?: IncomingMessage[];
  readonly sendAISharedEvent?: (
    type: "ai_shared_message" | "ai_shared_typing" | "ai_shared_citations",
    payload: Record<string, unknown>
  ) => void;
  readonly isConnected?: boolean;
  readonly hideUntilHover?: boolean;
}

export function RoomSidebar({
  roomId,
  currentUserId = null,
  chatMessages = [],
  sendChatMessage = () => {},
  aiSharedEvents = [],
  sendAISharedEvent = () => {},
  isConnected = false,
  hideUntilHover = false,
}: RoomSidebarProps) {
  const [openPanel, setOpenPanel] = useState<PanelId>(null);
  const isPanelOpen = openPanel !== null;

  return (
    <>
      <div className="group fixed right-0 top-1/2 z-30 -translate-y-1/2">
        {hideUntilHover && (
          <div
            className="absolute right-0 top-1/2 h-44 w-8 -translate-y-1/2"
            aria-hidden
          />
        )}
        <aside
          className={cn(
            "flex flex-col gap-2 pr-4 transition-all duration-300",
            hideUntilHover &&
              !isPanelOpen &&
              "translate-x-10 opacity-0 pointer-events-none group-hover:translate-x-0 group-hover:opacity-100 group-hover:pointer-events-auto"
          )}
        >
          {panels.map(({ id, label, icon }) => (
            <Button
              key={id ?? "x"}
              variant="outline"
              size="icon"
              aria-label={label}
              onClick={() => setOpenPanel(id)}
              className="rounded-2xl size-12 border-rust-brown-200 bg-white/60 hover:bg-rust-brown-100 text-rust-brown-950 shadow-xl"
            >
              {icon}
            </Button>
          ))}
        </aside>
      </div>

      <Sheet open={openPanel === "tasks"} onOpenChange={(open) => !open && setOpenPanel(null)}>
        <SheetContent side="right" className="rounded-l-3xl shadow-xl border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-rust-brown-950">Tasks</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden pt-4">
            <TasksPanel roomId={roomId} />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={openPanel === "spotify"} onOpenChange={(open) => !open && setOpenPanel(null)}>
        <SheetContent side="right" className="rounded-l-3xl shadow-xl border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-rust-brown-950">Spotify</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden pt-4">
            <SpotifyPanel roomId={roomId} />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={openPanel === "ai"} onOpenChange={(open) => !open && setOpenPanel(null)}>
        <SheetContent side="right" className="rounded-l-3xl shadow-xl border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 min-h-[60vh] sm:max-w-xl md:max-w-2xl lg:max-w-3xl">
          <SheetHeader>
            <SheetTitle className="text-rust-brown-950">AI Assistant</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden pt-4">
            <AIPanel roomId={roomId} currentUserId={currentUserId} aiSharedEvents={aiSharedEvents} sendAISharedEvent={sendAISharedEvent} />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={openPanel === "notes"} onOpenChange={(open) => !open && setOpenPanel(null)}>
        <SheetContent side="right" className="rounded-l-3xl shadow-xl border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-rust-brown-950">Notes</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden pt-4">
            <NotesPanel roomId={roomId} />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={openPanel === "chat"} onOpenChange={(open) => !open && setOpenPanel(null)}>
        <SheetContent side="right" className="rounded-l-3xl shadow-xl border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-rust-brown-950">Room Chat</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden pt-4 min-h-[400px]">
            <RoomChatPanel
              roomId={roomId}
              enabled={!!roomId}
              chatMessages={chatMessages}
              sendChatMessage={sendChatMessage}
              isConnected={isConnected}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
