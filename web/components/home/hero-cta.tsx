"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useIsDemoMode } from "@/lib/demo-context";
import { getStoredDemoSession } from "@/lib/auth-demo";
import { getMe } from "@/lib/api";
import { useAuthModal } from "@/components/auth/auth-modal-provider";

/**
 * Hero CTA buttons: Try Demo Room + Sign in (or Create a room when logged in).
 * Uses the same auth logic as the Navbar.
 */
export function HeroCTA() {
  const isDemo = useIsDemoMode();
  const { openAuthModal } = useAuthModal();
  const [realUser, setRealUser] = useState<{ username: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(!isDemo);

  const demoSession = globalThis.window === undefined ? null : getStoredDemoSession();
  const isLoggedIn = isDemo ? !!demoSession : !!realUser;

  useEffect(() => {
    if (isDemo) {
      queueMicrotask(() => setAuthLoading(false));
      return;
    }
    queueMicrotask(() => setAuthLoading(true));
    getMe()
      .then((u) => setRealUser({ username: u.username }))
      .catch(() => setRealUser(null))
      .finally(() => setAuthLoading(false));
  }, [isDemo]);

  return (
    <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
      <Link href="/room">
        <Button size="lg" className="rounded-2xl bg-primary px-8 hover:bg-rust-brown-600">
          Try Demo Room
        </Button>
      </Link>
      {authLoading && (
        <Button
          size="lg"
          variant="outline"
          className="rounded-2xl border-rust-brown-300 text-foreground"
          disabled
        >
          …
        </Button>
      )}
      {!authLoading && isLoggedIn && (
        <Link href="/rooms">
          <Button size="lg" variant="outline" className="rounded-2xl border-rust-brown-300 text-foreground">
            Create a room
          </Button>
        </Link>
      )}
      {!authLoading && !isLoggedIn && (
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="rounded-2xl border-rust-brown-300 text-foreground"
          onClick={() => openAuthModal("login")}
        >
          Sign in
        </Button>
      )}
    </div>
  );
}
