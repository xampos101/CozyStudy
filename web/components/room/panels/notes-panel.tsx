"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Loader2,
  Share2,
  ExternalLink,
  Paperclip,
  FileText,
  Image as ImageIcon,
  Download,
} from "lucide-react";
import { useDemo, useIsDemoMode } from "@/lib/demo-context";
import {
  listNotes,
  createNote,
  uploadNoteAttachment,
  type NotePublic,
  type NoteAttachment,
} from "@/lib/api";
import { TiptapEditor } from "@/components/editor/tiptap-editor";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface NotesPanelProps {
  readonly roomId?: string;
}

export function NotesPanel({ roomId }: NotesPanelProps) {
  const { notes: demoNotes } = useDemo();
  const isDemoMode = useIsDemoMode();
  const [notes, setNotes] = useState<NotePublic[]>([]);
  const [loading, setLoading] = useState(!isDemoMode);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("<p></p>");
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [noteAttachments, setNoteAttachments] = useState<
    Record<string, NoteAttachment[]>
  >({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchNotes = useCallback(async () => {
    try {
      const list = await listNotes();
      setNotes(list);
    } catch {
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      return;
    }
    fetchNotes();
  }, [isDemoMode, fetchNotes]);

  const displayNotes = isDemoMode ? demoNotes : notes;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim() || isDemoMode) return;
    setAdding(true);
    try {
      const note = await createNote({
        title: newTitle.trim(),
        content: newContent.trim(),
        content_type: "html",
      });
      setNotes((prev) => [note, ...prev]);
      setNewTitle("");
      setNewContent("<p></p>");
    } finally {
      setAdding(false);
    }
  }

  const handleUploadClick = (noteId: string) => {
    setUploadingFor(noteId);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadingFor) return;
    const noteId = uploadingFor;
    setUploadingFor(null);
    if (fileInputRef.current) fileInputRef.current.value = "";

    try {
      setUploadError(null);
      const att = await uploadNoteAttachment(noteId, file);
      setNoteAttachments((prev) => ({
        ...prev,
        [noteId]: [...(prev[noteId] || []), att],
      }));
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed.");
    }
  };

  const isImage = (mimeType: string) => mimeType.startsWith("image/");

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4">
      <h2 className="mb-4 text-lg font-semibold">Notes</h2>
      {!isDemoMode && (
        <form onSubmit={handleAdd} className="mb-4 flex flex-col gap-2">
          <Input
            placeholder="Title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-xl"
          />
          <TiptapEditor
            content={newContent}
            onChange={setNewContent}
            placeholder="Write your note content..."
            className="min-h-[150px]"
          />
          <Button
            type="submit"
            disabled={adding}
            size="sm"
            className="rounded-xl"
          >
            {adding ? <Loader2 className="size-4 animate-spin" /> : "Add note"}
          </Button>
        </form>
      )}
      {uploadError && (
        <div className="mb-2 text-xs text-red-600">{uploadError}</div>
      )}
      {/* Hidden file input for attachment uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading...
        </div>
      ) : (
        <ScrollArea className="flex-1 pr-4">
          <div className="space-y-3">
            {displayNotes.map((note) => {
              const atts = noteAttachments[note.id] || [];
              return (
                <Card
                  key={note.id}
                  className="rounded-2xl border-rust-brown-200"
                >
                  <CardHeader className="py-3 px-4">
                    <CardTitle className="text-sm font-medium">
                      {note.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="py-0 px-4 pb-3">
                    <p className="line-clamp-3 text-sm text-rust-brown-950/80">
                      {note.content}
                    </p>
                    {note.tags && note.tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {note.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-soft-peach px-2 py-0.5 text-xs text-rust-brown-800"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {/* Attachments */}
                    {atts.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {atts.map((att) => (
                          <a
                            key={att.id}
                            href={`${API_BASE}/uploads/${att.file_path}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 rounded-lg bg-muted px-2 py-1 text-xs hover:bg-muted/80 transition-colors"
                          >
                            {isImage(att.mime_type) ? (
                              <ImageIcon className="size-3 text-muted-foreground" />
                            ) : (
                              <FileText className="size-3 text-muted-foreground" />
                            )}
                            <span className="flex-1 truncate">
                              {att.file_name}
                            </span>
                            <Download className="size-3 text-muted-foreground" />
                          </a>
                        ))}
                      </div>
                    )}
                    {/* Actions row */}
                    {!isDemoMode && (
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => handleUploadClick(note.id)}
                        >
                          <Paperclip className="size-3" />
                          Upload
                        </Button>
                        {note.is_shared_to_forum && note.forum_post_id ? (
                          <Link href={`/forum/${note.forum_post_id}`}>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
                            >
                              <ExternalLink className="size-3" />
                              View on forum
                            </Button>
                          </Link>
                        ) : (
                          <Link href={`/forum?share=${note.id}`}>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
                            >
                              <Share2 className="size-3" />
                              Share to forum
                            </Button>
                          </Link>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
