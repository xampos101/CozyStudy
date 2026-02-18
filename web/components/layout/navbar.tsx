"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, LayoutGrid, FileText, MessageSquare, MessageCircle, User, Users, LogOut, ChevronDown, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getMe, logout } from "@/lib/api";
import { useAuthModal } from "@/components/auth/auth-modal-provider";
import { FriendsSidebar } from "@/components/friends/friends-sidebar";

const navLinks = [
  { href: "/", label: "Home", icon: LayoutGrid },
  { href: "/rooms", label: "Rooms", icon: BookOpen },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/forum", label: "Forum", icon: MessageSquare },
  { href: "/ai-chat", label: "AI Chat", icon: Sparkles },
  { href: "/features", label: "Features", icon: FileText },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { openAuthModal } = useAuthModal();

  const [realUser, setRealUser] = useState<{ username: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const isLoggedIn = !!realUser;

  useEffect(() => {
    queueMicrotask(() => setAuthLoading(true));
    getMe()
      .then((u) => setRealUser({ username: u.username }))
      .catch(() => setRealUser(null))
      .finally(() => setAuthLoading(false));
  }, [pathname]);

  async function handleLogout() {
    try {
      await logout();
      setRealUser(null);
      router.refresh();
    } catch {
      setRealUser(null);
      router.refresh();
    }
  }

  let authContent: ReactNode;
  if (authLoading) {
    authContent = <span className="text-sm text-muted-foreground">…</span>;
  } else if (isLoggedIn) {
    authContent = (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="default"
            className="gap-1.5 rounded-xl border-rust-brown-200 transition-cozy"
          >
            <User className="size-5" />
            <span className="hidden sm:inline">{realUser?.username}</span>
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
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              setFriendsOpen(true);
            }}
            className="flex cursor-pointer items-center gap-2"
          >
            <Users className="size-5" />
            Friends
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
    );
  } else {
    authContent = (
      <Button
        type="button"
        variant="outline"
        size="default"
        className="gap-1.5 rounded-xl border-rust-brown-200 transition-cozy"
        onClick={() => openAuthModal("login")}
      >
        <User className="size-5" />
        Sign in
      </Button>
    );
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
          {authContent}
        </div>
      </div>
      <Sheet open={friendsOpen} onOpenChange={setFriendsOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Friends</SheetTitle>
          </SheetHeader>
          <FriendsSidebar onClose={() => setFriendsOpen(false)} />
        </SheetContent>
      </Sheet>
    </header>
  );
}
