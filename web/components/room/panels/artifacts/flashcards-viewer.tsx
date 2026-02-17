"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { RoomFlashcardItem } from "@/lib/api";
import { MarkdownContent } from "./markdown-content";

interface FlashcardsViewerProps {
  flashcards: RoomFlashcardItem[];
}

export function FlashcardsViewer({ flashcards }: Readonly<FlashcardsViewerProps>) {
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const safeCards = useMemo(
    () => flashcards.filter((c) => c.question?.trim() && c.answer?.trim()),
    [flashcards],
  );

  if (safeCards.length === 0) {
    return <p className="text-xs text-muted-foreground">No flashcards available for this artifact.</p>;
  }

  const current = safeCards[Math.min(index, safeCards.length - 1)];

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Card {index + 1} / {safeCards.length}
      </p>
      <div className="rounded-lg border border-rust-brown-200 bg-rust-brown-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-rust-brown-700">Question</p>
        <div className="mt-1 text-sm text-rust-brown-950">
          <MarkdownContent content={current.question} />
        </div>
        {showAnswer ? (
          <>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-rust-brown-700">Answer</p>
            <div className="mt-1 text-sm text-rust-brown-900">
              <MarkdownContent content={current.answer} />
            </div>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setShowAnswer((v) => !v)}>
          {showAnswer ? "Hide answer" : "Show answer"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={index === 0}
          onClick={() => {
            setIndex((v) => Math.max(0, v - 1));
            setShowAnswer(false);
          }}
        >
          Previous
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={index >= safeCards.length - 1}
          onClick={() => {
            setIndex((v) => Math.min(safeCards.length - 1, v + 1));
            setShowAnswer(false);
          }}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
