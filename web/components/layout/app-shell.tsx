"use client";

import { Navbar } from "@/components/layout/navbar";
import { useFocusMode } from "@/lib/focus-mode-context";

export function AppShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isFocusMode } = useFocusMode();

  return (
    <>
      {!isFocusMode && <Navbar />}
      {children}
    </>
  );
}
