"use client";

import { MarkdownContent } from "./markdown-content";

interface QuizViewerProps {
  markdown: string;
}

export interface QuizItem {
  question: string;
  answer: string | null;
}

/**
 * Parse quiz markdown: numbered questions (1. or 1)), "Question N:", "Q N.", and answers "Answer:", "A:", "**Answer**".
 */
export function parseQuiz(markdown: string): QuizItem[] {
  const lines = markdown.split(/\r?\n/);
  const items: QuizItem[] = [];
  let currentQuestion: string | null = null;
  let pendingLines: string[] = [];

  function flushQuestion() {
    if (currentQuestion !== null) {
      const fullQuestion = pendingLines.length ? [currentQuestion, ...pendingLines].join(" ") : currentQuestion;
      items.push({ question: fullQuestion.trim(), answer: null });
      currentQuestion = null;
      pendingLines = [];
    }
  }

  let inAnswer = false;
  for (const line of lines) {
    const trimmed = line.trim();
    const isQuestion =
      /^\d+[\.\)]\s+/.test(trimmed) ||
      /^question\s*\d*[\.\)]?\s*:/i.test(trimmed) ||
      /^q\s*\d*[\.\)]?\s*[:\s]/i.test(trimmed) ||
      /^ερώτηση\s*\d*[\.\)]?\s*:/i.test(trimmed);
    const isAnswer =
      /^answer\s*\d*[\.\)]?\s*:/i.test(trimmed) ||
      /^answer\s*[\.\)]?\s*:/i.test(trimmed) ||
      /^\*\*answer\*\*:\s*/i.test(trimmed) ||
      /^\*\*answer\*\*\s*:?\s*/i.test(trimmed) ||
      /^\*\*απάντηση\*\*:\s*/i.test(trimmed) ||
      /^\*\*απάντηση\*\*\s*:?\s*/i.test(trimmed) ||
      /^a\s*[\.\)]?\s*[:\s]/i.test(trimmed) ||
      /^απάντηση\s*\d*[\.\)]?\s*:/i.test(trimmed) ||
      /^απάντηση\s*[\.\)]?\s*:/i.test(trimmed);

    if (isQuestion) {
      inAnswer = false;
      flushQuestion();
      currentQuestion = trimmed
        .replace(/^\d+[\.\)]\s+/, "")
        .replace(/^question\s*\d*[\.\)]?\s*:\s*/i, "")
        .replace(/^q\s*\d*[\.\)]?\s*[:\s]*/i, "")
        .replace(/^ερώτηση\s*\d*[\.\)]?\s*:\s*/i, "")
        .trim();
      continue;
    }
    if (isAnswer && items.length > 0) {
      inAnswer = true;
      const answer = trimmed
        .replace(/^answer\s*\d*[\.\)]?\s*:\s*/i, "")
        .replace(/^answer\s*[\.\)]?\s*:\s*/i, "")
        .replace(/^\*\*answer\*\*:\s*/i, "")
        .replace(/^\*\*answer\*\*\s*:?\s*/i, "")
        .replace(/^\*\*απάντηση\*\*:\s*/i, "")
        .replace(/^\*\*απάντηση\*\*\s*:?\s*/i, "")
        .replace(/^a\s*[\.\)]?\s*[:\s]*/i, "")
        .replace(/^απάντηση\s*\d*[\.\)]?\s*:\s*/i, "")
        .replace(/^απάντηση\s*[\.\)]?\s*:\s*/i, "")
        .trim();
      items[items.length - 1].answer = answer;
      currentQuestion = null;
      pendingLines = [];
      continue;
    }
    if (trimmed) {
      if (currentQuestion !== null) {
        pendingLines.push(trimmed);
      } else if (inAnswer && items.length > 0 && items[items.length - 1].answer !== null) {
        items[items.length - 1].answer += "\n" + trimmed;
      } else if (items.length > 0 && items[items.length - 1].answer === null) {
        items[items.length - 1].answer = trimmed;
      }
    }
  }
  flushQuestion();
  return items;
}

export function QuizViewer({ markdown }: Readonly<QuizViewerProps>) {
  const items = parseQuiz(markdown);

  if (items.length === 0) {
    return (
      <div className="max-h-72 overflow-auto rounded-lg border border-rust-brown-200 bg-rust-brown-50 p-3 text-sm text-rust-brown-950 leading-relaxed">
        <p className="mb-2 text-xs font-medium text-rust-brown-600">Quiz content (unparsed):</p>
        <MarkdownContent content={markdown} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map((item, idx) => (
        <details key={`${idx}-${item.question.slice(0, 30)}`} className="rounded-lg border border-rust-brown-200 bg-rust-brown-50 p-2">
          <summary className="cursor-pointer text-sm font-medium text-rust-brown-900">
            {idx + 1}. <MarkdownContent content={item.question} className="inline" />
          </summary>
          <div className="mt-2 text-sm text-rust-brown-800">
            <MarkdownContent content={item.answer ?? "No explicit answer provided."} />
          </div>
        </details>
      ))}
    </div>
  );
}
