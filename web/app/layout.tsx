import type { Metadata } from "next";
import { Geist, Geist_Mono, Chivo_Mono } from "next/font/google";
import "./globals.css";
import { DemoProvider } from "@/lib/demo-context";
import { AuthModalProvider } from "@/components/auth/auth-modal-provider";
import { ToastProvider } from "@/components/ui/toast";
import { FocusModeProvider } from "@/lib/focus-mode-context";
import { AppShell } from "@/components/layout/app-shell";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const chivoMono = Chivo_Mono({
  variable: "--font-chivo-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CozyStudy",
  description: "Collaborative study platform with Pomodoro, notes, and more",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} ${chivoMono.variable} antialiased bg-background`}
      >
        <DemoProvider>
          <FocusModeProvider>
            <AuthModalProvider>
              <ToastProvider>
                <AppShell>{children}</AppShell>
              </ToastProvider>
            </AuthModalProvider>
          </FocusModeProvider>
        </DemoProvider>
      </body>
    </html>
  );
}
