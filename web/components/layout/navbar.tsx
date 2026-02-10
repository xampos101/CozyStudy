"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, LayoutGrid, FileText, MessageSquare, User, LogOut, ChevronDown, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDemo, useIsDemoMode } from "@/lib/demo-context";
import { getStoredDemoSession, clearStoredDemoSession } from "@/lib/auth-demo";
import { getMe, logout } from "@/lib/api";

const navLinks = [
  { href: "/", label: "Home", icon: LayoutGrid },
  { href: "/rooms", label: "Rooms", icon: BookOpen },
  { href: "/forum", label: "Forum", icon: MessageSquare },
  { href: "/ai-chat", label: "AI Chat", icon: Sparkles },
  { href: "/features", label: "Features", icon: FileText },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const isDemo = useIsDemoMode();
  const { setDemoMode } = useDemo();

  const [realUser, setRealUser] = useState<{ username: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(!isDemo);
  const [mounted, setMounted] = useState(false);

  const demoSession = typeof window !== "undefined" ? getStoredDemoSession() : null;
  const isLoggedIn = isDemo ? !!demoSession : !!realUser;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isDemo) {
      setAuthLoading(false);
      return;
    }
    getMe()
      .then((u) => setRealUser({ username: u.username }))
      .catch(() => setRealUser(null))
      .finally(() => setAuthLoading(false));
  }, [isDemo, pathname]);

  async function handleLogout() {
    if (isDemo) {
      clearStoredDemoSession();
      setDemoMode(true);
      router.push("/login");
      router.refresh();
      return;
    }
    try {
      await logout();
      setRealUser(null);
      router.push("/login");
      router.refresh();
    } catch {
      setRealUser(null);
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 transition-cozy">
      <div className="container flex h-24 flex-wrap items-center justify-between gap-2 pl-2 pr-4 py-2 sm:py-0">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 font-semibold text-foreground transition-opacity hover:opacity-90"
        >
          <Image
            src="/cozystudy-letters.png"
            alt="CozyStudy"
            width={320}
            height={82}
            className="h-40 w-auto object-contain"
          />
        </Link>

        <nav className="flex flex-wrap items-center justify-center gap-1">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const isActive =
              pathname === href || (href !== "/" && pathname.startsWith(href));
            return (
              <Link key={href} href={href}>
                <Button
                  variant={isActive ? "default" : "ghost"}
                  size="default"
                  className={`gap-1.5 rounded-xl transition-cozy ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-soft-peach hover:text-foreground"
                  }`}
                >
                  <Icon className="size-5 shrink-0" />
                  <span className="hidden md:inline">{label}</span>
                </Button>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {mounted && (
            <button
              type="button"
              onClick={() => setDemoMode(!isDemo)}
              className="rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors hover:bg-muted"
              title={isDemo ? "Switch to real API" : "Switch to demo mode"}
              aria-pressed={isDemo}
            >
              {isDemo ? (
                <span className="rounded-full bg-tea-green px-2.5 py-0.5 text-rust-brown-900">
                  Demo
                </span>
              ) : (
                <span className="rounded-full bg-rust-brown-200 px-2.5 py-0.5 text-rust-brown-800">
                  Live
                </span>
              )}
            </button>
          )}
          {authLoading ? (
            <span className="text-sm text-muted-foreground">…</span>
          ) : isLoggedIn ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="default"
                  className="gap-1.5 rounded-xl border-rust-brown-200 transition-cozy"
                >
                  <User className="size-5" />
                  <span className="hidden sm:inline">
                    {isDemo ? demoSession?.user.username : realUser?.username}
                  </span>
                  <ChevronDown className="size-5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem asChild>
                  <Link href="/profile" className="flex cursor-pointer items-center gap-2">
                    <User className="size-5" />
                    Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={handleLogout}
                  className="cursor-pointer gap-2"
                >
                  <LogOut className="size-5" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link href="/login">
              <Button
                variant="outline"
                size="default"
                className="gap-1.5 rounded-xl border-rust-brown-200 transition-cozy"
              >
                <User className="size-5" />
                Sign in
              </Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
