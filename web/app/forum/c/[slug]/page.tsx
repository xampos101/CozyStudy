"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import {
  MessageSquare,
  Loader2,
  User,
  Plus,
  FileText,
  Trash2,
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useDemo } from "@/lib/demo-context";
import {
  getForumCommunity,
  listForumPosts,
  setForumPostVote,
  deleteForumPost,
  getMe,
  type ForumPostPublic,
  type ForumPostSort,
  type ForumTopTime,
  type ForumCommunityPublic,
} from "@/lib/api";

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export default function ForumCommunityPage() {
  const params = useParams();
  const slug = params?.slug as string | undefined;
  const { isDemoMode } = useDemo();
  const [community, setCommunity] = useState<ForumCommunityPublic | null>(null);
  const [posts, setPosts] = useState<ForumPostPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<ForumPostSort>("new");
  const [topTime, setTopTime] = useState<ForumTopTime>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [pendingDeletePostId, setPendingDeletePostId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const { showToast } = useToast();

  const fetchData = useCallback(async () => {
    if (!slug || isDemoMode) return;
    setLoading(true);
    setError(null);
    try {
      if (offset === 0) {
        const [comm, res] = await Promise.all([
          getForumCommunity(slug),
          listForumPosts(20, 0, null, {
            community_slug: slug,
            sort,
            top_time: sort === "top" ? topTime : undefined,
            q: searchQuery.trim() || undefined,
          }),
        ]);
        setCommunity(comm);
        setPosts(res.items);
        setTotal(res.total);
      } else {
        const res = await listForumPosts(20, offset, null, {
          community_slug: slug,
          sort,
          top_time: sort === "top" ? topTime : undefined,
          q: searchQuery.trim() || undefined,
        });
        setPosts((prev) => [...prev, ...res.items]);
        setTotal(res.total);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load community");
      if (offset === 0) {
        setCommunity(null);
        setPosts([]);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, sort, topTime, searchQuery, offset, isDemoMode]);

  useEffect(() => {
    setOffset(0);
  }, [sort, topTime]);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      return;
    }
    getMe()
      .then((u) => setCurrentUserId(u.id))
      .catch(() => setCurrentUserId(null));
    fetchData();
  }, [isDemoMode, fetchData]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
  };

  const loadMore = () => {
    setOffset((prev) => prev + 20);
  };

  const handleVote = async (post: ForumPostPublic, value: 1 | -1 | 0) => {
    if (isDemoMode) return;
    const prevVote = post.user_vote;
    const prevScore = post.score;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, user_vote: value, score: p.score - prevVote + value } : p
      )
    );
    try {
      await setForumPostVote(post.id, value);
    } catch {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, user_vote: prevVote, score: prevScore } : p))
      );
      showToast("Failed to update vote.", "error");
    }
  };

  const handleDeletePost = async () => {
    const postId = pendingDeletePostId;
    if (!postId || isDemoMode) return;
    setDeleteSubmitting(true);
    try {
      await deleteForumPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast("Post deleted.", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to delete post", "error");
    } finally {
      setDeleteSubmitting(false);
      setPendingDeletePostId(null);
    }
  };

  const formatDate = (s: string) => {
    const d = new Date(s);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return d.toLocaleDateString();
  };

  if (isDemoMode) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
        <div className="container mx-auto px-4 py-12">
          <p className="text-muted-foreground">Forum requires signing in.</p>
          <Link href="/forum" className="mt-4 inline-block">
            <Button variant="outline" className="rounded-xl">
              Back to forum
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (loading && !community) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
        <div className="container mx-auto px-4 py-12">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading...
          </div>
        </div>
      </div>
    );
  }

  if (error || !community) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
        <div className="container mx-auto px-4 py-12">
          <p className="text-destructive">{error ?? "Community not found"}</p>
          <Link href="/forum" className="mt-4 inline-block">
            <Button variant="outline" className="rounded-xl">
              <ArrowLeft className="size-4" />
              Back to forum
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto px-4 py-12">
        <Link
          href="/forum"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Forum
        </Link>
        <div className="mt-4 rounded-2xl border border-rust-brown-200 bg-card p-6">
          <h1 className="text-2xl font-bold text-rust-brown-900">c/{community.slug}</h1>
          <p className="mt-1 text-muted-foreground">{community.name}</p>
          {community.description && (
            <p className="mt-2 text-sm text-muted-foreground">{community.description}</p>
          )}
        </div>

        <form
          className="mt-6 flex gap-2"
          onSubmit={handleSearchSubmit}
          role="search"
        >
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search posts in this community…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="rounded-xl pl-9"
              aria-label="Search posts"
            />
          </div>
          <Button type="submit" variant="secondary" className="rounded-xl">
            Search
          </Button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Link href={slug ? `/forum?community=${encodeURIComponent(slug)}` : "/forum"}>
            <Button className="rounded-xl bg-primary">
              <Plus className="size-4" />
              New post
            </Button>
          </Link>
          <div className="flex gap-1 rounded-xl border border-rust-brown-200 bg-card p-1">
            {(["new", "top", "hot"] as const).map((s) => (
              <Button
                key={s}
                variant={sort === s ? "secondary" : "ghost"}
                size="sm"
                className="rounded-lg capitalize"
                onClick={() => setSort(s)}
              >
                {s}
              </Button>
            ))}
          </div>
          {sort === "top" && (
            <div className="flex gap-1 rounded-xl border border-rust-brown-200 bg-card p-1">
              {(
                [
                  ["day", "24h"],
                  ["week", "Week"],
                  ["month", "Month"],
                  ["all", "All"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  variant={topTime === value ? "secondary" : "ghost"}
                  size="sm"
                  className="rounded-lg text-xs"
                  onClick={() => setTopTime(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
        </div>

        {loading && offset === 0 ? (
          <div className="mt-8 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading posts...
          </div>
        ) : posts.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-rust-brown-200 bg-card p-8 text-center">
            <FileText className="mx-auto size-12 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">
              {searchQuery.trim()
                ? `No posts found for "${searchQuery.trim()}". Try different keywords.`
                : "No posts in this community yet."}
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {posts.map((post) => (
              <div
                key={post.id}
                className="flex gap-3 rounded-2xl border border-rust-brown-200 bg-card shadow-sm transition-shadow hover:shadow-md"
              >
                <div
                  className="flex flex-col items-center justify-start gap-0 py-3 pl-2 pr-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary"
                    onClick={() => handleVote(post, post.user_vote === 1 ? 0 : 1)}
                  >
                    <ChevronUp
                      className={`size-5 ${post.user_vote === 1 ? "text-primary fill-primary" : ""}`}
                    />
                  </Button>
                  <span className="min-w-[1.5rem] text-center text-sm font-medium tabular-nums">
                    {post.score}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary"
                    onClick={() => handleVote(post, post.user_vote === -1 ? 0 : -1)}
                  >
                    <ChevronDown
                      className={`size-5 ${post.user_vote === -1 ? "text-primary fill-primary" : ""}`}
                    />
                  </Button>
                </div>
                <Link href={`/forum/${post.id}`} className="min-w-0 flex-1 py-4 pr-4">
                  <h2 className="font-semibold text-foreground hover:underline">{post.title}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                    {post.author && (
                      <span className="flex items-center gap-1">
                        <User className="size-4" />
                        {post.author.username}
                      </span>
                    )}
                    <span>{formatDate(post.created_at)}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">
                      {post.category}
                    </span>
                    <span className="flex items-center gap-1">
                      <MessageSquare className="size-3" />
                      {post.comment_count}
                    </span>
                    {currentUserId === post.author_id && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-auto p-0 text-muted-foreground hover:text-destructive"
                        onClick={(e) => {
                          e.preventDefault();
                          setPendingDeletePostId(post.id);
                        }}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    )}
                  </div>
                  {post.excerpt && (
                    <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                      {stripHtml(post.excerpt)}
                    </p>
                  )}
                </Link>
              </div>
            ))}
            {posts.length < total && (
              <div className="flex justify-center pt-4">
                <Button
                  variant="outline"
                  className="rounded-xl"
                  onClick={loadMore}
                  disabled={loading}
                >
                  {loading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    "Load more"
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {pendingDeletePostId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-xl">
            <p className="text-foreground">Delete this post?</p>
            <div className="mt-4 flex gap-2">
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => setPendingDeletePostId(null)}
                disabled={deleteSubmitting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="rounded-xl"
                onClick={handleDeletePost}
                disabled={deleteSubmitting}
              >
                {deleteSubmitting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  "Delete"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
