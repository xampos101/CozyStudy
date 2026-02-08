"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { BookOpen, LayoutGrid, FileText, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsDemoMode } from "@/lib/demo-context";

const navLinks = [
  { href: "/", label: "Home", icon: LayoutGrid },
  { href: "/rooms", label: "Rooms", icon: BookOpen },
  { href: "/room", label: "Study Room", icon: BookOpen },
  { href: "/features", label: "Features", icon: FileText },
];

export function Navbar() {
  const pathname = usePathname();
  const isDemo = useIsDemoMode();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 transition-cozy">
      <div className="container flex h-20 flex-wrap items-center justify-between gap-2 pl-2 pr-4 py-2 sm:py-0">
        <Link
          href="/"
          className="flex items-center gap-2 font-semibold text-foreground transition-opacity hover:opacity-90 shrink-0"
        >
          <Image
            src="/cozystudy-letters.png"
            alt="CozyStudy"
            width={280}
            height={72}
            className="h-32 w-auto object-contain"
          />
        </Link>

        <nav className="flex flex-wrap items-center justify-center gap-1">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href || (href !== "/" && pathname.startsWith(href));
            return (
              <Link key={href} href={href}>
                <Button
                  variant={isActive ? "default" : "ghost"}
                  size="sm"
                  className={`gap-1.5 rounded-xl transition-cozy ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-soft-peach hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="hidden md:inline">{label}</span>
                </Button>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {isDemo && (
            <span className="rounded-full bg-tea-green px-2.5 py-0.5 text-xs font-medium text-rust-brown-900">
              Demo
            </span>
          )}
          <Link href="/login">
            <Button variant="outline" size="sm" className="gap-1.5 rounded-xl border-rust-brown-200 transition-cozy">
              <User className="size-4" />
              Sign in
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
}
