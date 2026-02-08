"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useDemo } from "@/lib/demo-context";

export function NotesPanel() {
  const { notes } = useDemo();

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4">
      <h2 className="mb-4 text-lg font-semibold">Notes</h2>
      <ScrollArea className="flex-1 pr-4">
        <div className="space-y-3">
          {notes.map((note) => (
            <Card key={note.id} className="rounded-2xl border-rust-brown-200">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm font-medium">{note.title}</CardTitle>
              </CardHeader>
              <CardContent className="py-0 px-4 pb-3">
                <p className="line-clamp-3 text-sm text-rust-brown-950/80">
                  {note.content}
                </p>
                {note.tags.length > 0 && (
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
              </CardContent>
            </Card>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
