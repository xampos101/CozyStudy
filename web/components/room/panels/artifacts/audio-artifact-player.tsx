"use client";

import { useEffect, useMemo, useRef } from "react";

interface AudioArtifactPlayerProps {
  artifactId: string;
  src: string;
  script: string | null;
}

const STORAGE_PREFIX = "cozystudy:room-ai:audio:";

export function AudioArtifactPlayer({
  artifactId,
  src,
  script,
}: Readonly<AudioArtifactPlayerProps>) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const storageKey = useMemo(() => `${STORAGE_PREFIX}${artifactId}`, [artifactId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const saved = window.localStorage.getItem(storageKey);
    if (saved) {
      const parsed = Number(saved);
      if (!Number.isNaN(parsed) && parsed > 0) {
        el.currentTime = parsed;
      }
    }

    const onTimeUpdate = () => {
      window.localStorage.setItem(storageKey, String(el.currentTime));
    };
    el.addEventListener("timeupdate", onTimeUpdate);
    return () => el.removeEventListener("timeupdate", onTimeUpdate);
  }, [storageKey]);

  return (
    <div className="space-y-2">
      <audio ref={audioRef} controls preload="metadata" className="w-full">
        <source src={src} type="audio/mpeg" />
      </audio>
      {script ? (
        <details>
          <summary className="cursor-pointer text-xs font-medium text-rust-brown-700">
            View script
          </summary>
          <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded-md bg-rust-brown-50 p-2 text-xs text-rust-brown-900">
            {script}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
