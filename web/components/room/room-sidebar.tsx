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
  readonly chatMessages?: RoomChatMessagePayload[];
  readonly sendChatMessage?: (content: string) => void;
  readonly isConnected?: boolean;
}

export function RoomSidebar({
  roomId,
  chatMessages = [],
  sendChatMessage = () => {},
  isConnected = false,
}: RoomSidebarProps) {
  const [openPanel, setOpenPanel] = useState<PanelId>(null);

  return (
    <>
      <aside className="fixed top-1/2 right-4 z-30 -translate-y-1/2 flex flex-col gap-2">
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
        <SheetContent side="right" className="rounded-l-3xl shadow-xl border-rust-brown-200 bg-soft-peach-50 text-rust-brown-950 sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-rust-brown-950">AI Assistant</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden pt-4">
            <AIPanel roomId={roomId} />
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
