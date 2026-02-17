"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { User, Mail, AtSign, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMe } from "@/lib/api";
import { useIsDemoMode } from "@/lib/demo-context";
import { getStoredDemoSession } from "@/lib/auth-demo";
import type { UserPublic } from "@/lib/api";

export default function ProfilePage() {
  const router = useRouter();
  const isDemo = useIsDemoMode();
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isDemo) {
      const demoSession = getStoredDemoSession();
      if (demoSession?.user) {
        queueMicrotask(() =>
          setUser({
            id: demoSession.user.id,
            email: demoSession.user.email,
            username: demoSession.user.username,
            full_name: null,
            avatar_url: null,
            is_active: true,
            is_verified: false,
            created_at: new Date(0).toISOString(),
          })
        );
      } else {
        router.replace("/login");
      }
      queueMicrotask(() => setLoading(false));
      return;
    }
    getMe()
      .then(setUser)
      .catch(() => router.replace("/login"))
      .finally(() => setLoading(false));
  }, [isDemo, router]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto max-w-2xl px-4 py-12">
        <Card className="rounded-2xl border-rust-brown-200 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="text-2xl font-semibold text-rust-brown-900">
              Profile
            </CardTitle>
            <CardDescription>
              Your account information
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex size-16 items-center justify-center rounded-full bg-rust-brown-200">
                <User className="size-8 text-rust-brown-700" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-foreground">
                  {user.full_name || user.username}
                </h2>
                {user.full_name && (
                  <p className="text-sm text-muted-foreground">@{user.username}</p>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-rust-brown-100 bg-soft-peach-30 p-4">
                <AtSign className="size-5 text-rust-brown-600" />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Username</p>
                  <p className="text-foreground">{user.username}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-rust-brown-100 bg-soft-peach-30 p-4">
                <Mail className="size-5 text-rust-brown-600" />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Email</p>
                  <p className="text-foreground">{user.email}</p>
                </div>
              </div>
              {user.full_name && (
                <div className="flex items-center gap-3 rounded-xl border border-rust-brown-100 bg-soft-peach-30 p-4">
                  <User className="size-5 text-rust-brown-600" />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Full name</p>
                    <p className="text-foreground">{user.full_name}</p>
                  </div>
                </div>
              )}
            </div>

            <Link href="/rooms">
              <Button variant="outline" className="w-full rounded-xl border-rust-brown-300">
                Back to rooms
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
