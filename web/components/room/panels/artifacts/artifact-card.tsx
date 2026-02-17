"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode } from "react";

interface ArtifactCardProps {
  title: string;
  subtitle: string;
  expanded: boolean;
  onToggle: () => void;
  actions?: ReactNode;
  children: ReactNode;
}

export function ArtifactCard({
  title,
  subtitle,
  expanded,
  onToggle,
  actions,
  children,
}: Readonly<ArtifactCardProps>) {
  return (
    <article className="rounded-xl border border-rust-brown-200 bg-white/70 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={onToggle}
          aria-expanded={expanded}
        >
          {expanded ? (
            <ChevronDown className="mt-0.5 size-4 text-rust-brown-700" aria-hidden />
          ) : (
            <ChevronRight className="mt-0.5 size-4 text-rust-brown-700" aria-hidden />
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-rust-brown-900 leading-snug">{title}</p>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </button>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {expanded ? <div className="mt-3">{children}</div> : null}
    </article>
  );
}
