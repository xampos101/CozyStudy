"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import {
  MessageSquare,
  Loader2,
  User,
  Plus,
  FileText,
  Paperclip,
  X,
  Image as ImageIcon,
  Trash2,
  ChevronUp,
  ChevronDown,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { useDemo } from "@/lib/demo-context";
import { useAuthModal } from "@/components/auth/auth-modal-provider";
import {
  listForumPosts,
  listForumCommunities,
  createForumCommunity,
  listNotes,
  createForumPost,
  setForumPostVote,
  uploadForumAttachment,
  deleteForumPost,
  getMe,
  type ForumPostPublic,
  type ForumPostSort,
  type ForumTopTime,
  type ForumCommunityPublic,
  type NotePublic,
} from "@/lib/api";

const CATEGORIES = ["general", "questions", "tips", "resources", "other"];
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

type PostMode = "standalone" | "note";

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function ForumPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const shareNoteId = searchParams.get("share");
  const { isDemoMode } = useDemo();
  const { openAuthModal } = useAuthModal();
  const [posts, setPosts] = useState<ForumPostPublic[]>([]);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<ForumPostSort>("new");
  const [searchQuery, setSearchQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [topTime, setTopTime] = useState<ForumTopTime>("all");
  const [communities, setCommunities] = useState<ForumCommunityPublic[]>([]);
  const [communitySearch, setCommunitySearch] = useState("");
  const [communitySearchResults, setCommunitySearchResults] = useState<
    ForumCommunityPublic[]
  >([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [showCreateCommunity, setShowCreateCommunity] = useState(false);
  const [communityName, setCommunityName] = useState("");
  const [communitySlug, setCommunitySlug] = useState("");
  const [communityDesc, setCommunityDesc] = useState("");
  const [communitySubmitting, setCommunitySubmitting] = useState(false);

  // New post modal
  const [showNewPost, setShowNewPost] = useState(false);
  const [postMode, setPostMode] = useState<PostMode>("standalone");
  const [notes, setNotes] = useState<NotePublic[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [postTitle, setPostTitle] = useState("");
  const [postContent, setPostContent] = useState("");
  const [postExcerpt, setPostExcerpt] = useState("");
  const [postCategory, setPostCategory] = useState("general");
  const [postCommunityId, setPostCommunityId] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeletePostId, setPendingDeletePostId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listForumPosts(20, offset, category, {
        sort,
        top_time: sort === "top" ? topTime : undefined,
        q: searchQuery.trim() || undefined,
      });
      if (offset === 0) {
        setPosts(res.items);
      } else {
        setPosts((prev) => [...prev, ...res.items]);
      }
      setTotal(res.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load forum posts");
    } finally {
      setLoading(false);
    }
  }, [category, sort, topTime, searchQuery, offset]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
  };

  const loadMore = () => {
    setOffset((prev) => prev + 20);
  };

  const fetchCommunities = useCallback(async () => {
    try {
      const res = await listForumCommunities({ limit: 30 });
      setCommunities(res.items);
    } catch {
      setCommunities([]);
    }
  }, []);

  useEffect(() => {
    setOffset(0);
  }, [category, sort, topTime]);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getMe()
      .then((u) => setCurrentUserId(u.id))
      .catch(() => setCurrentUserId(null));
    fetchPosts();
  }, [isDemoMode, fetchPosts]);

  useEffect(() => {
    if (!isDemoMode) fetchCommunities();
  }, [isDemoMode, fetchCommunities]);

  useEffect(() => {
    const term = communitySearch.trim();
    if (!term) {
      setCommunitySearchResults([]);
      return;
    }
    let cancelled = false;
    listForumCommunities({ search: term, limit: 30 })
      .then((res) => {
        if (!cancelled) setCommunitySearchResults(res.items);
      })
      .catch(() => {
        if (!cancelled) setCommunitySearchResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, [communitySearch]);

  const displayedCommunities =
    communitySearch.trim() ? communitySearchResults : communities.slice(0, 10);

  const communitySlugParam = searchParams.get("community");

  // Auto-open new post modal when share or community param is present
  useEffect(() => {
    if (shareNoteId && !isDemoMode) {
      setShowNewPost(true);
      setPostMode("note");
    } else if (communitySlugParam && !isDemoMode) {
      setShowNewPost(true);
    }
  }, [shareNoteId, communitySlugParam, isDemoMode]);

  // Pre-fill community when opening from community page
  useEffect(() => {
    if (communitySlugParam && communities.length > 0) {
      const c = communities.find((x) => x.slug === communitySlugParam);
      if (c) setPostCommunityId(c.id);
    }
  }, [communitySlugParam, communities]);

  // Load notes when modal opens in note mode
  useEffect(() => {
    if (showNewPost && postMode === "note" && !isDemoMode) {
      setNotesLoading(true);
      listNotes()
        .then((list) => setNotes(list.filter((n) => !n.is_shared_to_forum)))
        .catch(() => setNotes([]))
        .finally(() => setNotesLoading(false));
    }
  }, [showNewPost, postMode, isDemoMode]);

  // Auto-select note from URL param
  useEffect(() => {
    if (showNewPost && shareNoteId && notes.length > 0 && !selectedNoteId) {
      const note = notes.find((n) => n.id === shareNoteId);
      if (note) {
        setSelectedNoteId(note.id);
        setPostTitle(note.title);
        const plainContent = stripHtml(note.content);
        setPostExcerpt(
          plainContent.slice(0, 200) + (plainContent.length > 200 ? "..." : "")
        );
        setPostCategory("general");
      }
    }
  }, [showNewPost, shareNoteId, notes, selectedNoteId]);

  const handleSelectNote = (note: NotePublic) => {
    setSelectedNoteId(note.id);
    setPostTitle(note.title);
    const plainContent = stripHtml(note.content);
    setPostExcerpt(
      plainContent.slice(0, 200) + (plainContent.length > 200 ? "..." : "")
    );
    setPostCategory("general");
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const accepted: File[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      const mimeAllowed = ALLOWED_ATTACHMENT_MIME.has(file.type);
      const extensionAllowed = /\.(pdf|png|jpe?g)$/i.test(file.name);
      const sizeAllowed = file.size > 0 && file.size <= MAX_ATTACHMENT_BYTES;
      if ((mimeAllowed || extensionAllowed) && sizeAllowed) {
        accepted.push(file);
      } else {
        const reason = !sizeAllowed ? "too large (max 10MB)" : "unsupported type";
        rejected.push(`${file.name} (${reason})`);
      }
    }

    if (accepted.length > 0) {
      setSelectedFiles((prev) => [...prev, ...accepted]);
    }
    if (rejected.length > 0) {
      const msg = `Some files were rejected: ${rejected.join(", ")}`;
      setError(msg);
      showToast(msg, "error");
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const resetModal = (clearError = true) => {
    setShowNewPost(false);
    setPostMode("standalone");
    setSelectedNoteId(null);
    setPostTitle("");
    setPostContent("");
    setPostExcerpt("");
    setPostCategory("general");
    setPostCommunityId(null);
    setSelectedFiles([]);
    if (clearError) setError(null);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim() || isDemoMode) return;
    if (postMode === "note" && !selectedNoteId) return;
    if (postMode === "standalone" && !postContent.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      const post = await createForumPost({
        note_id: postMode === "note" ? selectedNoteId : null,
        title: postTitle.trim(),
        content: postMode === "standalone" ? postContent.trim() : null,
        excerpt: postExcerpt.trim() || null,
        category: postCategory,
        community_id: postCommunityId || null,
      });

      // Upload attachments
      const failedUploads: string[] = [];
      for (const file of selectedFiles) {
        try {
          await uploadForumAttachment(post.id, file);
        } catch (uploadError) {
          const message =
            uploadError instanceof Error ? uploadError.message : "upload failed";
          failedUploads.push(`${file.name}: ${message}`);
        }
      }

      if (failedUploads.length === 0) {
        resetModal();
        fetchPosts();
        const hasAttachments = selectedFiles.length > 0;
        showToast(
          hasAttachments
            ? "Post and attachments uploaded successfully."
            : "Post created successfully.",
          "success"
        );
        return;
      }

      const allFailed = failedUploads.length === selectedFiles.length;
      const summary = allFailed
        ? "Post created, but all attachments failed to upload."
        : `Post created, but ${failedUploads.length}/${selectedFiles.length} attachments failed.`;
      const details = failedUploads.join(" | ");
      const fullMessage = `${summary} ${details}`;
      resetModal(false);
      setError(fullMessage);
      fetchPosts();
      showToast(summary, "error");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create post");
      showToast(e instanceof Error ? e.message : "Failed to create post", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (post: ForumPostPublic, value: 1 | -1 | 0) => {
    if (isDemoMode) return;
    const prevVote = post.user_vote;
    const prevScore = post.score;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              user_vote: value,
              score: p.score - prevVote + value,
            }
          : p
      )
    );
    try {
      await setForumPostVote(post.id, value);
    } catch {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, user_vote: prevVote, score: prevScore } : p
        )
      );
      showToast("Failed to update vote.", "error");
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!communityName.trim() || !communitySlug.trim() || isDemoMode) return;
    setCommunitySubmitting(true);
    setError(null);
    try {
      const c = await createForumCommunity({
        name: communityName.trim(),
        slug: communitySlug.trim().toLowerCase().replace(/\s+/g, "-"),
        description: communityDesc.trim() || null,
      });
      setShowCreateCommunity(false);
      setCommunityName("");
      setCommunitySlug("");
      setCommunityDesc("");
      fetchCommunities();
      showToast("Community created.", "success");
      window.location.href = `/forum/c/${c.slug}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create community");
      showToast(e instanceof Error ? e.message : "Failed to create community", "error");
    } finally {
      setCommunitySubmitting(false);
    }
  };

  const handleDeletePost = async () => {
    const postId = pendingDeletePostId;
    if (!postId || isDemoMode) return;
    setDeleteSubmitting(true);
    try {
      await deleteForumPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast("Post deleted successfully.", "success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete post");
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
          <h1 className="text-3xl font-bold text-rust-brown-900 md:text-4xl">
            Forum
          </h1>
          <p className="mt-2 text-muted-foreground">
            Share notes and discuss with the community.
          </p>
          <div className="mt-8 rounded-2xl border border-rust-brown-200 bg-card p-8 text-center">
            <MessageSquare className="mx-auto size-12 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">
              Forum is available when you sign in. Switch to Live mode to view
              and post.
            </p>
            <Button
              type="button"
              className="mt-4 rounded-2xl bg-primary hover:bg-rust-brown-600"
              onClick={() => openAuthModal("login")}
            >
              Sign in
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto px-4 py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-rust-brown-900 md:text-4xl">
              Forum
            </h1>
            <p className="mt-2 text-muted-foreground">
              Share notes and discuss with the community.
            </p>
          </div>
          <Button
            className="rounded-2xl bg-primary hover:bg-rust-brown-600"
            onClick={() => {
              resetModal();
              setShowNewPost(true);
            }}
          >
            <Plus className="size-4" />
            New post
          </Button>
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
              placeholder="Search posts by title…"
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

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex flex-wrap gap-2">
            <Button
              variant={category === null ? "default" : "outline"}
              size="sm"
              className="rounded-xl"
              onClick={() => setCategory(null)}
            >
              All
            </Button>
            {CATEGORIES.map((c) => (
              <Button
                key={c}
                variant={category === c ? "default" : "outline"}
                size="sm"
                className="rounded-xl capitalize"
                onClick={() => setCategory(c)}
              >
                {c}
              </Button>
            ))}
          </div>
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

        {error && !showNewPost && (
          <div className="mt-4 rounded-xl bg-destructive/10 px-4 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {loading && offset === 0 ? (
          <div className="mt-8 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading...
          </div>
        ) : posts.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-rust-brown-200 bg-card p-8 text-center">
            <FileText className="mx-auto size-12 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">
              {searchQuery.trim()
                ? `No posts found for "${searchQuery.trim()}". Try different keywords.`
                : "No posts yet. Be the first to share!"}
            </p>
          </div>
        ) : (
          <div className="mt-6 flex gap-6">
            <div className="min-w-0 flex-1 space-y-4">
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
                      onClick={() =>
                        handleVote(post, post.user_vote === 1 ? 0 : 1)
                      }
                    >
                      <ChevronUp
                        className={`size-5 ${
                          post.user_vote === 1 ? "text-primary fill-primary" : ""
                        }`}
                      />
                    </Button>
                    <span className="min-w-[1.5rem] text-center text-sm font-medium tabular-nums">
                      {post.score}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary"
                      onClick={() =>
                        handleVote(post, post.user_vote === -1 ? 0 : -1)
                      }
                    >
                      <ChevronDown
                        className={`size-5 ${
                          post.user_vote === -1
                            ? "text-primary fill-primary"
                            : ""
                        }`}
                      />
                    </Button>
                  </div>
                  <Link href={`/forum/${post.id}`} className="min-w-0 flex-1 py-4 pr-4">
                    <h2 className="font-semibold text-foreground hover:underline">
                      {post.title}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                      {post.author && (
                        <span className="flex items-center gap-1">
                          <User className="size-4" />
                          {post.author.username}
                        </span>
                      )}
                      <span>{formatDate(post.created_at)}</span>
                      {post.community && (
                        <span
                          role="link"
                          tabIndex={0}
                          className="cursor-pointer rounded-full bg-soft-peach px-2 py-0.5 text-xs hover:bg-soft-peach/80"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            router.push(`/forum/c/${post.community!.slug}`);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              router.push(`/forum/c/${post.community!.slug}`);
                            }
                          }}
                        >
                          c/{post.community.slug}
                        </span>
                      )}
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">
                        {post.category}
                      </span>
                      {post.note_id && (
                        <span className="rounded-full bg-tea-green/50 px-2 py-0.5 text-xs">
                          From note
                        </span>
                      )}
                    </div>
                    {post.excerpt && (
                      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                        {stripHtml(post.excerpt)}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-4 text-sm text-muted-foreground">
                      {(post.attachments?.length ?? 0) > 0 && (
                        <span className="flex items-center gap-1">
                          <Paperclip className="size-3" />
                          {post.attachments.length}
                        </span>
                      )}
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
            <aside className="hidden w-56 shrink-0 lg:block">
              <div className="sticky top-4 rounded-2xl border border-rust-brown-200 bg-card p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground">
                    Communities
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setShowCreateCommunity(true)}
                  >
                    <Plus className="size-3" />
                  </Button>
                </div>
                <Input
                  type="search"
                  placeholder="Search communities…"
                  value={communitySearch}
                  onChange={(e) => setCommunitySearch(e.target.value)}
                  className="mt-3 h-8 rounded-lg text-sm"
                  aria-label="Search communities"
                />
                <ul className="mt-3 space-y-1">
                  {displayedCommunities.map((c) => (
                    <li key={c.id}>
                      <Link
                        href={`/forum/c/${c.slug}`}
                        className="block rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        c/{c.slug}
                      </Link>
                    </li>
                  ))}
                  {displayedCommunities.length === 0 && (
                    <li className="px-2 py-1.5 text-sm text-muted-foreground">
                      {communitySearch.trim()
                        ? "No communities match."
                        : "No communities yet."}
                    </li>
                  )}
                </ul>
              </div>
            </aside>
          </div>
        )}

        <div className="mt-8">
          <Link href="/">
            <Button
              variant="ghost"
              className="text-muted-foreground hover:text-foreground"
            >
              Back to home
            </Button>
          </Link>
        </div>
      </div>

      {/* New Post Modal */}
      {showNewPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !submitting && resetModal()}
          role="dialog"
          aria-modal
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-rust-brown-200 bg-card p-4 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-semibold text-foreground">
              Create new post
            </h2>

            {/* Mode selector */}
            <div className="mt-4 flex gap-2">
              <Button
                variant={postMode === "standalone" ? "default" : "outline"}
                size="sm"
                className="rounded-xl"
                onClick={() => {
                  setPostMode("standalone");
                  setSelectedNoteId(null);
                }}
              >
                Write post
              </Button>
              <Button
                variant={postMode === "note" ? "default" : "outline"}
                size="sm"
                className="rounded-xl"
                onClick={() => setPostMode("note")}
              >
                Share from note
              </Button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}

            <form onSubmit={handleCreatePost} className="mt-4 space-y-4">
              {postMode === "note" && (
                <div>
                  <Label>Select a note to share</Label>
                  {notesLoading ? (
                    <div className="mt-2 flex gap-2 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      Loading notes...
                    </div>
                  ) : notes.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      No notes available to share. Create a note first.
                    </p>
                  ) : (
                    <div className="mt-2 max-h-40 space-y-2 overflow-y-auto rounded-xl border border-rust-brown-200 p-2">
                      {notes.map((note) => (
                        <button
                          key={note.id}
                          type="button"
                          className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                            selectedNoteId === note.id
                              ? "bg-primary/10 text-primary"
                              : "hover:bg-muted"
                          }`}
                          onClick={() => handleSelectNote(note)}
                        >
                          {note.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <Label htmlFor="post-title">Title</Label>
                <Input
                  id="post-title"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="Post title"
                  required
                  className="mt-1"
                />
              </div>

              {postMode === "standalone" && (
                <div>
                  <Label htmlFor="post-content">Content</Label>
                  <textarea
                    id="post-content"
                    value={postContent}
                    onChange={(e) => setPostContent(e.target.value)}
                    placeholder="Write your post..."
                    rows={6}
                    required
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <Label htmlFor="post-excerpt">
                  Excerpt (optional preview text)
                </Label>
                <textarea
                  id="post-excerpt"
                  value={postExcerpt}
                  onChange={(e) => setPostExcerpt(e.target.value)}
                  placeholder="Brief summary..."
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <Label htmlFor="post-category">Category</Label>
                <select
                  id="post-category"
                  value={postCategory}
                  onChange={(e) => setPostCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="post-community">Community (optional)</Label>
                <select
                  id="post-community"
                  value={postCommunityId ?? ""}
                  onChange={(e) => setPostCommunityId(e.target.value || null)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      c/{c.slug}
                    </option>
                  ))}
                </select>
              </div>

              {/* File upload */}
              <div>
                <Label>Attachments (images / PDF)</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  multiple
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-1 gap-1 rounded-xl"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="size-4" />
                  Add files
                </Button>
                {selectedFiles.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {selectedFiles.map((file, i) => (
                      <div
                        key={`${file.name}-${i}`}
                        className="flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-sm"
                      >
                        {file.type.startsWith("image/") ? (
                          <ImageIcon className="size-4 text-muted-foreground" />
                        ) : (
                          <FileText className="size-4 text-muted-foreground" />
                        )}
                        <span className="flex-1 truncate">{file.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {(file.size / 1024).toFixed(0)} KB
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFile(i)}
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Remove attachment ${file.name}`}
                        >
                          <X className="size-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => resetModal()}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-primary hover:bg-rust-brown-600"
                  disabled={
                    !postTitle.trim() ||
                    (postMode === "note" && !selectedNoteId) ||
                    (postMode === "standalone" && !postContent.trim()) ||
                    submitting
                  }
                >
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Posting...
                    </>
                  ) : (
                    "Post"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Community Modal */}
      {showCreateCommunity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !communitySubmitting && setShowCreateCommunity(false)}
          role="dialog"
          aria-modal
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rust-brown-200 bg-card p-4 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-semibold text-foreground">
              Create community
            </h2>
            <form onSubmit={handleCreateCommunity} className="mt-4 space-y-4">
              <div>
                <Label htmlFor="community-name">Name</Label>
                <Input
                  id="community-name"
                  value={communityName}
                  onChange={(e) => {
                    setCommunityName(e.target.value);
                    if (!communitySlug || communitySlug === communityName.toLowerCase().replace(/\s+/g, "-"))
                      setCommunitySlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                  }}
                  placeholder="e.g. Study Tips"
                  required
                  className="mt-1 rounded-xl"
                />
              </div>
              <div>
                <Label htmlFor="community-slug">Slug (URL)</Label>
                <Input
                  id="community-slug"
                  value={communitySlug}
                  onChange={(e) => setCommunitySlug(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
                  placeholder="e.g. study-tips"
                  required
                  className="mt-1 rounded-xl"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  c/{communitySlug || "slug"}
                </p>
              </div>
              <div>
                <Label htmlFor="community-desc">Description (optional)</Label>
                <Input
                  id="community-desc"
                  value={communityDesc}
                  onChange={(e) => setCommunityDesc(e.target.value)}
                  placeholder="Short description"
                  className="mt-1 rounded-xl"
                />
              </div>
              {error && (
                <div className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => setShowCreateCommunity(false)}
                  disabled={communitySubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl"
                  disabled={communitySubmitting || !communityName.trim() || !communitySlug.trim()}
                >
                  {communitySubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={pendingDeletePostId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeletePostId(null);
        }}
        title="Delete post"
        description="Are you sure you want to delete this post?"
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={handleDeletePost}
      />
    </div>
  );
}

export default function ForumPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
          <div className="container mx-auto px-4 py-12">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading forum...
            </div>
          </div>
        </div>
      }
    >
      <ForumPageContent />
    </Suspense>
  );
}
