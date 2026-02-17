"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import {
  MessageSquare,
  Loader2,
  Heart,
  User,
  Plus,
  FileText,
  Paperclip,
  X,
  Image as ImageIcon,
  Trash2,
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
  listNotes,
  createForumPost,
  toggleForumLike,
  uploadForumAttachment,
  deleteForumPost,
  getMe,
  type ForumPostPublic,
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
  const searchParams = useSearchParams();
  const shareNoteId = searchParams.get("share");
  const { isDemoMode } = useDemo();
  const { openAuthModal } = useAuthModal();
  const [posts, setPosts] = useState<ForumPostPublic[]>([]);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeletePostId, setPendingDeletePostId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const fetchPosts = useCallback(async () => {
    try {
      const res = await listForumPosts(20, 0, category);
      setPosts(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load forum posts");
    } finally {
      setLoading(false);
    }
  }, [category]);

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

  // Auto-open new post modal when share param is present
  useEffect(() => {
    if (shareNoteId && !isDemoMode) {
      setShowNewPost(true);
      setPostMode("note");
    }
  }, [shareNoteId, isDemoMode]);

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

  const handleToggleLike = async (post: ForumPostPublic) => {
    if (isDemoMode) return;
    try {
      const res = await toggleForumLike(post.id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                liked_by_user: res.liked,
                like_count: p.like_count + (res.liked ? 1 : -1),
              }
            : p
        )
      );
    } catch {
      showToast("Failed to update like.", "error");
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

        <div className="mt-6 flex flex-wrap gap-2">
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

        {error && !showNewPost && (
          <div className="mt-4 rounded-xl bg-destructive/10 px-4 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading...
          </div>
        ) : posts.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-rust-brown-200 bg-card p-8 text-center">
            <FileText className="mx-auto size-12 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">
              No posts yet. Be the first to share!
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {posts.map((post) => (
              <Link key={post.id} href={`/forum/${post.id}`}>
                <div className="rounded-2xl border border-rust-brown-200 bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-semibold text-foreground">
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
                        <span className="rounded-full bg-soft-peach px-2 py-0.5 text-xs capitalize">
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
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="shrink-0 gap-1 text-muted-foreground"
                        onClick={(e) => {
                          e.preventDefault();
                          handleToggleLike(post);
                        }}
                      >
                        <Heart
                          className={`size-4 ${
                            post.liked_by_user
                              ? "fill-destructive text-destructive"
                              : ""
                          }`}
                        />
                        {post.like_count}
                      </Button>
                      {currentUserId === post.author_id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.preventDefault();
                            setPendingDeletePostId(post.id);
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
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
