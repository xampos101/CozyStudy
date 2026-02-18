"use client";

import { useMemo, useState } from "react";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RoomFlashcardItem } from "@/lib/api";
import { MarkdownContent } from "./markdown-content";

/**
 * Parse flashcards from raw LLM output (JSON in code fences or bare array/object).
 * Mirrors backend _parse_flashcards_json so we can show cards when backend didn't persist content_json.
 */
function parseFlashcardsFromRaw(raw: string): RoomFlashcardItem[] {
  let text = raw.trim();
  if (!text) return [];
  text = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const arrayMatch = text.match(/\[[\s\S]*\]/);
    const objectMatch = text.match(/\{[\s\S]*\}/);
    try {
      if (arrayMatch) parsed = JSON.parse(arrayMatch[0]);
      else if (objectMatch) parsed = JSON.parse(objectMatch[0]);
      else return [];
    } catch {
      return [];
    }
  }
  let cards: unknown[] = [];
  if (Array.isArray(parsed)) cards = parsed;
  else if (parsed && typeof parsed === "object" && "flashcards" in parsed) cards = (parsed as { flashcards: unknown[] }).flashcards ?? [];
  else if (parsed && typeof parsed === "object" && "cards" in parsed) cards = (parsed as { cards: unknown[] }).cards ?? [];
  const out: RoomFlashcardItem[] = [];
  const toStr = (x: unknown): string => {
    if (x == null) return "";
    if (typeof x === "string") return x.trim();
    if (typeof x === "number" || typeof x === "boolean") return String(x);
    return "";
  };
  for (const item of cards) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const question = toStr(o.question ?? o.q);
    const answer = toStr(o.answer ?? o.a);
    if (question && answer) out.push({ question, answer });
  }
  return out;
}

interface FlashcardsViewerProps {
  flashcards: RoomFlashcardItem[];
  /** When flashcards are empty, show this as fallback (e.g. raw markdown) so user sees content could not be parsed. */
  rawMarkdown?: string | null;
}

export function FlashcardsViewer({ flashcards, rawMarkdown }: Readonly<FlashcardsViewerProps>) {
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const safeCards = useMemo(() => {
    const fromProp = flashcards.filter((c) => c.question?.trim() && c.answer?.trim());
    if (fromProp.length > 0) return fromProp;
    if (rawMarkdown?.trim()) return parseFlashcardsFromRaw(rawMarkdown);
    return [];
  }, [flashcards, rawMarkdown]);

  if (safeCards.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          {rawMarkdown?.trim()
            ? "Flashcards content could not be parsed. You can view the raw content below."
            : "No flashcards available for this artifact."}
        </p>
        {rawMarkdown?.trim() ? (
          <div>
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="text-xs font-medium text-rust-brown-700 hover:underline"
            >
              {showRaw ? "Hide raw content" : "Show raw content"}
            </button>
            {showRaw ? (
              <div className="mt-2 max-h-48 overflow-auto rounded-md border border-rust-brown-200 bg-rust-brown-50 p-2 text-xs text-rust-brown-950">
                <MarkdownContent content={rawMarkdown} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  const current = safeCards[Math.min(index, safeCards.length - 1)];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="flex size-8 items-center justify-center rounded-lg border border-rust-brown-200 bg-white/80 text-rust-brown-600" aria-hidden>
          <Layers className="size-4" />
        </span>
        <p className="text-xs">
          Card {index + 1} / {safeCards.length}
        </p>
      </div>
      <div className="rounded-lg border border-rust-brown-200 bg-rust-brown-50 p-3 shadow-sm">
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
