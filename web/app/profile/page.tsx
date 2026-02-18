"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { User, Mail, AtSign, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getMe,
  getMeStats,
  updateMeProfile,
  uploadMeAvatar,
  type UserPublic,
  type UserStatsPublic,
} from "@/lib/api";
import { useIsDemoMode } from "@/lib/demo-context";
import { getStoredDemoSession } from "@/lib/auth-demo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { CloudPet } from "@/components/profile/cloud-pet";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

function toAssetUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl;
  return `${API_BASE}/uploads/${pathOrUrl.replace(/^\/+/, "")}`;
}

export default function ProfilePage() {
  const router = useRouter();
  const isDemo = useIsDemoMode();
  const { showToast } = useToast();
  const [user, setUser] = useState<UserPublic | null>(null);
  const [stats, setStats] = useState<UserStatsPublic | null>(null);
  const [fullNameDraft, setFullNameDraft] = useState("");
  const [bioDraft, setBioDraft] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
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
            bio: null,
            is_active: true,
            is_verified: false,
            created_at: new Date(0).toISOString(),
          })
        );
        queueMicrotask(() =>
          setStats({
            current_streak: 0,
            longest_streak: 0,
            total_completed_pomodoros: 0,
            pet_stage: "seed",
          })
        );
      } else {
        router.replace("/login");
      }
      queueMicrotask(() => setLoading(false));
      return;
    }
    Promise.all([getMe(), getMeStats()])
      .then(([me, meStats]) => {
        setUser(me);
        setStats(meStats);
      })
      .catch(() => router.replace("/login"))
      .finally(() => setLoading(false));
  }, [isDemo, router]);

  useEffect(() => {
    if (!user) return;
    setFullNameDraft(user.full_name ?? "");
    setBioDraft(user.bio ?? "");
  }, [user]);

  async function handleSaveProfile() {
    if (!user) return;
    setSavingProfile(true);
    try {
      const updated = await updateMeProfile({
        full_name: fullNameDraft.trim() || null,
        bio: bioDraft.trim() || null,
      });
      setUser(updated);
      showToast("Profile updated.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to update profile.", "error");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAvatarUpload(file: File) {
    setUploadingAvatar(true);
    try {
      const updated = await uploadMeAvatar(file);
      setUser(updated);
      showToast("Profile image updated.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Avatar upload failed.", "error");
    } finally {
      setUploadingAvatar(false);
    }
  }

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
              <div className="relative flex size-20 items-center justify-center overflow-hidden rounded-full bg-rust-brown-200">
                {toAssetUrl(user.avatar_url) ? (
                  <img
                    src={toAssetUrl(user.avatar_url) ?? ""}
                    alt="Profile avatar"
                    className="size-full object-cover"
                  />
                ) : (
                  <User className="size-8 text-rust-brown-700" />
                )}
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

            <div className="space-y-2 rounded-xl border border-rust-brown-100 bg-soft-peach-30 p-4">
              <Label htmlFor="avatar-upload" className="text-rust-brown-900">
                Profile image
              </Label>
              <Input
                id="avatar-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={uploadingAvatar}
                className="border-rust-brown-200 bg-white"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleAvatarUpload(file);
                  e.target.value = "";
                }}
              />
              <p className="text-xs text-muted-foreground">
                JPG, PNG, WEBP, GIF up to 10MB.
              </p>
              {uploadingAvatar && (
                <p className="text-sm text-muted-foreground">Uploading image...</p>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-rust-brown-100 bg-soft-peach-30 p-4">
              <div>
                <Label htmlFor="profile-full-name" className="text-rust-brown-900">
                  Full name
                </Label>
                <Input
                  id="profile-full-name"
                  value={fullNameDraft}
                  onChange={(e) => setFullNameDraft(e.target.value)}
                  placeholder="Your full name"
                  className="mt-2 border-rust-brown-200 bg-white"
                />
              </div>
              <div>
                <Label htmlFor="profile-bio" className="text-rust-brown-900">
                  Bio
                </Label>
                <textarea
                  id="profile-bio"
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  maxLength={500}
                  rows={4}
                  placeholder="Tell others a bit about yourself..."
                  className="mt-2 w-full rounded-xl border border-rust-brown-200 bg-white px-3 py-2 text-sm text-rust-brown-950 focus:outline-none focus:ring-2 focus:ring-rust-brown-300"
                />
                <p className="mt-1 text-right text-xs text-muted-foreground">
                  {bioDraft.length}/500
                </p>
              </div>
              <Button
                type="button"
                onClick={() => void handleSaveProfile()}
                disabled={savingProfile}
                className="w-full rounded-xl"
              >
                {savingProfile ? "Saving..." : "Save profile"}
              </Button>
            </div>

            {stats && (
              <CloudPet
                stage={stats.pet_stage}
                currentStreak={stats.current_streak}
                totalCompletedPomodoros={stats.total_completed_pomodoros}
              />
            )}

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
              {user.bio && (
                <div className="flex items-start gap-3 rounded-xl border border-rust-brown-100 bg-soft-peach-30 p-4">
                  <Upload className="mt-0.5 size-5 text-rust-brown-600" />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Bio</p>
                    <p className="whitespace-pre-wrap text-foreground">{user.bio}</p>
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
