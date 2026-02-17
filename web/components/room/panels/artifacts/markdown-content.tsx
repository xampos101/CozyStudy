"use client";

import ReactMarkdown from "react-markdown";

interface MarkdownContentProps {
  content: string;
  className?: string;
}

/**
 * Renders markdown safely (no raw HTML). Use for chat, quiz, and study-guide content.
 */
export function MarkdownContent({ content, className }: Readonly<MarkdownContentProps>) {
  if (!content.trim()) return null;
  return (
    <div className={className}>
      <ReactMarkdown
        components={{
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          strong: ({ children }) => <strong className="font-semibold text-rust-brown-950">{children}</strong>,
          ul: ({ children }) => <ul className="list-disc pl-4 mb-2 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-4 mb-2 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="text-sm text-rust-brown-900">{children}</li>,
          h1: ({ children }) => <h1 className="text-lg font-bold mt-2 mb-1">{children}</h1>,
          h2: ({ children }) => <h2 className="text-base font-semibold mt-2 mb-1">{children}</h2>,
          h3: ({ children }) => <h3 className="text-sm font-semibold mt-2 mb-1">{children}</h3>,
          code: ({ children }) => (
            <code className="rounded bg-rust-brown-100 px-1 py-0.5 text-xs">{children}</code>
          ),
          pre: ({ children }) => (
            <pre className="overflow-auto rounded-md bg-rust-brown-50 p-2 text-xs mb-2">{children}</pre>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
