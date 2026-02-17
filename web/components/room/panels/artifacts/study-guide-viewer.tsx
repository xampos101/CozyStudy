"use client";

import { MarkdownContent } from "./markdown-content";

interface StudyGuideViewerProps {
  markdown: string;
}

export function StudyGuideViewer({ markdown }: Readonly<StudyGuideViewerProps>) {
  if (!markdown.trim()) return null;
  return (
    <div className="max-h-56 overflow-auto rounded-md border border-rust-brown-200 bg-rust-brown-50 p-2 text-xs text-rust-brown-950">
      <MarkdownContent content={markdown} />
    </div>
  );
}
