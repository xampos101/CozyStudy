"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import DOMPurify from "dompurify";
import {
  Loader2,
  User,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  FileText,
  Download,
  MessageSquare,
  Send,
  Paperclip,
  X,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast";
import { useDemo } from "@/lib/demo-context";
import {
  getForumPost,
  setForumPostVote,
  setForumCommentVote,
  createForumComment,
  uploadForumCommentAttachment,
  deleteForumPost,
  deleteForumComment,
  getMe,
  type ForumPostPublic,
  type ForumPostAttachment,
  type ForumPostComment,
  type ForumPostCommentAttachment,
} from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

function sanitizeHtml(content: string): string {
  return DOMPurify.sanitize(content, { USE_PROFILES: { html: true } });
}

function buildAttachmentUrl(filePath: string): string {
  if (/^https?:\/\//i.test(filePath)) {
    return filePath;
  }
  const normalizedPath = filePath.replaceAll("\\", "/").replace(/^\/+/, "");
  if (normalizedPath.startsWith("uploads/")) {
    return `${API_BASE}/${normalizedPath}`;
  }
  return `${API_BASE}/uploads/${normalizedPath}`;
}

type AttachmentLike = ForumPostAttachment | ForumPostCommentAttachment;
type UploadFailure = { fileName: string; reason: string };

function isPdfAttachment(mimeType: string): boolean {
  return mimeType === "application/pdf";
}

function AttachmentImageCarousel({
  attachments,
  maxHeightClassName,
}: Readonly<{
  attachments: AttachmentLike[];
  maxHeightClassName: string;
}>) {
  const imageAttachments = useMemo(
    () => attachments.filter((att) => att.mime_type.startsWith("image/")),
    [attachments]
  );
  const [currentIndex, setCurrentIndex] = useState(0);

  if (imageAttachments.length === 0) return null;

  const hasMultiple = imageAttachments.length > 1;
  const currentAttachment = imageAttachments[currentIndex % imageAttachments.length];

  const goPrevious = () => {
    if (!hasMultiple) return;
    setCurrentIndex((prev) => (prev - 1 + imageAttachments.length) % imageAttachments.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    setCurrentIndex((prev) => (prev + 1) % imageAttachments.length);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-rust-brown-200">
      <div className="relative">
        <Image
          src={buildAttachmentUrl(currentAttachment.file_path)}
          alt={currentAttachment.file_name}
          width={1200}
          height={800}
          unoptimized
          className={`${maxHeightClassName} w-full object-contain bg-muted`}
        />
        {hasMultiple && (
          <>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute left-2 top-1/2 size-8 -translate-y-1/2 rounded-full"
              onClick={goPrevious}
              aria-label="Previous image"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-2 top-1/2 size-8 -translate-y-1/2 rounded-full"
              onClick={goNext}
              aria-label="Next image"
            >
              <ChevronRight className="size-4" />
            </Button>
            <div className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
              {currentIndex + 1} / {imageAttachments.length}
            </div>
          </>
        )}
      </div>
      <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
        <span className="truncate">{currentAttachment.file_name}</span>
        <a
          href={buildAttachmentUrl(currentAttachment.file_path)}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-2 flex items-center gap-1 hover:text-foreground"
        >
          <Download className="size-3" />
          Download
        </a>
      </div>
    </div>
  );
}

function AttachmentPdfCarousel({
  attachments,
  viewerHeightClassName,
}: Readonly<{
  attachments: AttachmentLike[];
  viewerHeightClassName: string;
}>) {
  const pdfAttachments = useMemo(
    () => attachments.filter((att) => isPdfAttachment(att.mime_type)),
    [attachments]
  );
  const [currentIndex, setCurrentIndex] = useState(0);

  if (pdfAttachments.length === 0) return null;

  const hasMultiple = pdfAttachments.length > 1;
  const currentAttachment = pdfAttachments[currentIndex % pdfAttachments.length];
  const currentUrl = buildAttachmentUrl(currentAttachment.file_path);

  const goPrevious = () => {
    if (!hasMultiple) return;
    setCurrentIndex((prev) => (prev - 1 + pdfAttachments.length) % pdfAttachments.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    setCurrentIndex((prev) => (prev + 1) % pdfAttachments.length);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-rust-brown-200">
      <div className="relative bg-muted">
        <iframe
          src={`${currentUrl}#toolbar=1&navpanes=1&scrollbar=1`}
          title={currentAttachment.file_name}
          className={`${viewerHeightClassName} w-full`}
        />
        {hasMultiple && (
          <>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute left-2 top-2 size-8 rounded-full"
              onClick={goPrevious}
              aria-label="Previous PDF"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-2 top-2 size-8 rounded-full"
              onClick={goNext}
              aria-label="Next PDF"
            >
              <ChevronRight className="size-4" />
            </Button>
            <div className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
              {currentIndex + 1} / {pdfAttachments.length}
            </div>
          </>
        )}
      </div>
      <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
        <span className="truncate">{currentAttachment.file_name}</span>
        <div className="ml-2 flex items-center gap-3">
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground"
          >
            Open
          </a>
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 hover:text-foreground"
          >
            <Download className="size-3" />
            Download
          </a>
        </div>
      </div>
    </div>
  );
}

export default function ForumPostPage() {
  const params = useParams();
  const router = useRouter();
  const postId = params.id as string;
  const { isDemoMode } = useDemo();
  const [post, setPost] = useState<ForumPostPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const commentFileInputRef = useRef<HTMLInputElement>(null);
  const replyFileInputRef = useRef<HTMLInputElement>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [pendingDeletePost, setPendingDeletePost] = useState(false);
  const [pendingDeleteCommentId, setPendingDeleteCommentId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const { showToast } = useToast();

  const validateSelectedFiles = useCallback(
    (files: File[]) => {
      const accepted: File[] = [];
      const rejected: string[] = [];
      for (const file of files) {
        const mimeAllowed = ALLOWED_ATTACHMENT_MIME.has(file.type);
        const extensionAllowed = /\.(pdf|png|jpe?g)$/i.test(file.name);
        const sizeAllowed = file.size > 0 && file.size <= MAX_ATTACHMENT_BYTES;
        if ((mimeAllowed || extensionAllowed) && sizeAllowed) {
          accepted.push(file);
          continue;
        }
        const reason = !sizeAllowed ? "too large (max 10MB)" : "unsupported type";
        rejected.push(`${file.name} (${reason})`);
      }
      if (rejected.length > 0) {
        const message = `Some files were rejected: ${rejected.join(", ")}`;
        setError(message);
        showToast(message, "error");
      }
      return accepted;
    },
    [showToast]
  );

  const fetchPost = useCallback(async () => {
    if (!postId || isDemoMode) return;
    try {
      const data = await getForumPost(postId);
      setPost(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load post");
    } finally {
      setLoading(false);
    }
  }, [postId, isDemoMode]);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      setError("Forum requires signing in.");
      return;
    }
    getMe()
      .then((u) => setCurrentUserId(u.id))
      .catch(() => setCurrentUserId(null));
    fetchPost();
  }, [isDemoMode, fetchPost]);

  const handlePostVote = async (value: 1 | -1 | 0) => {
    if (!post || isDemoMode) return;
    const prevVote = post.user_vote;
    const prevScore = post.score;
    setPost((p) =>
      p ? { ...p, user_vote: value, score: p.score - prevVote + value } : null
    );
    try {
      await setForumPostVote(post.id, value);
    } catch {
      setPost((p) =>
        p ? { ...p, user_vote: prevVote, score: prevScore } : null
      );
      showToast("Failed to update vote.", "error");
    }
  };

  const handleCommentVote = async (comment: ForumPostComment, value: 1 | -1 | 0) => {
    if (isDemoMode) return;
    const prevVote = comment.user_vote;
    const prevScore = comment.score;
    setPost((p) => {
      if (!p) return null;
      return {
        ...p,
        comments: p.comments.map((c) =>
          c.id === comment.id
            ? { ...c, user_vote: value, score: c.score - prevVote + value }
            : c
        ),
      };
    });
    try {
      await setForumCommentVote(comment.id, value);
    } catch {
      setPost((p) => {
        if (!p) return null;
        return {
          ...p,
          comments: p.comments.map((c) =>
            c.id === comment.id
              ? { ...c, user_vote: prevVote, score: prevScore }
              : c
          ),
        };
      });
      showToast("Failed to update comment vote.", "error");
    }
  };

  const uploadCommentFiles = async (
    commentId: string,
    files: File[]
  ): Promise<{
    uploaded: ForumPostCommentAttachment[];
    failed: UploadFailure[];
  }> => {
    const uploaded: ForumPostCommentAttachment[] = [];
    const failed: UploadFailure[] = [];
    for (const file of files) {
      try {
        const att = await uploadForumCommentAttachment(commentId, file);
        uploaded.push(att);
      } catch (error) {
        failed.push({
          fileName: file.name,
          reason: error instanceof Error ? error.message : "upload failed",
        });
      }
    }
    return { uploaded, failed };
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !commentText.trim() || isDemoMode) return;
    setCommentSubmitting(true);
    try {
      const comment = await createForumComment(post.id, commentText.trim());
      const { uploaded: attachments, failed } = await uploadCommentFiles(comment.id, commentFiles);
      setPost((p) =>
        p
          ? {
              ...p,
              comments: [
                ...p.comments,
                { ...comment, attachments },
              ],
              comment_count: p.comment_count + 1,
            }
          : null
      );
      setCommentText("");
      setCommentFiles([]);
      if (commentFiles.length === 0) {
        showToast("Comment added.", "success");
      } else if (failed.length === 0) {
        showToast("Comment and attachments uploaded.", "success");
      } else if (failed.length === commentFiles.length) {
        const summary = "Comment added, but all attachments failed to upload.";
        setError(`${summary} ${failed.map((f) => `${f.fileName}: ${f.reason}`).join(" | ")}`);
        showToast(summary, "error");
      } else {
        const summary = `Comment added, but ${failed.length}/${commentFiles.length} attachments failed.`;
        setError(`${summary} ${failed.map((f) => `${f.fileName}: ${f.reason}`).join(" | ")}`);
        showToast(summary, "error");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add comment");
      showToast(e instanceof Error ? e.message : "Failed to add comment", "error");
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleAddReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !replyFor || !replyText.trim() || isDemoMode) return;
    setCommentSubmitting(true);
    try {
      const comment = await createForumComment(post.id, replyText.trim(), replyFor);
      const { uploaded: attachments, failed } = await uploadCommentFiles(comment.id, replyFiles);
      setPost((p) =>
        p
          ? {
              ...p,
              comments: [
                ...p.comments,
                { ...comment, attachments },
              ],
              comment_count: p.comment_count + 1,
            }
          : null
      );
      setReplyText("");
      setReplyFiles([]);
      setReplyFor(null);
      if (replyFiles.length === 0) {
        showToast("Reply added.", "success");
      } else if (failed.length === 0) {
        showToast("Reply and attachments uploaded.", "success");
      } else if (failed.length === replyFiles.length) {
        const summary = "Reply added, but all attachments failed to upload.";
        setError(`${summary} ${failed.map((f) => `${f.fileName}: ${f.reason}`).join(" | ")}`);
        showToast(summary, "error");
      } else {
        const summary = `Reply added, but ${failed.length}/${replyFiles.length} attachments failed.`;
        setError(`${summary} ${failed.map((f) => `${f.fileName}: ${f.reason}`).join(" | ")}`);
        showToast(summary, "error");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add reply");
      showToast(e instanceof Error ? e.message : "Failed to add reply", "error");
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    setDeleteSubmitting(true);
    try {
      await deleteForumPost(post.id);
      showToast("Post deleted successfully.", "success");
      router.push("/forum");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete post");
      showToast(e instanceof Error ? e.message : "Failed to delete post", "error");
    } finally {
      setDeleteSubmitting(false);
      setPendingDeletePost(false);
    }
  };

  const handleDeleteComment = async () => {
    const commentId = pendingDeleteCommentId;
    if (!commentId) return;
    setDeleteSubmitting(true);
    try {
      await deleteForumComment(commentId);
      setPost((p) =>
        p
          ? {
              ...p,
              comments: p.comments.filter((c) => c.id !== commentId),
              comment_count: Math.max(0, p.comment_count - 1),
            }
          : null
      );
      showToast("Comment deleted successfully.", "success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete comment");
      showToast(e instanceof Error ? e.message : "Failed to delete comment", "error");
    } finally {
      setDeleteSubmitting(false);
      setPendingDeleteCommentId(null);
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

  const isImage = (mimeType: string) => mimeType.startsWith("image/");

  const handleCommentFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const accepted = validateSelectedFiles(files);
    if (accepted.length > 0) {
      setCommentFiles((prev) => [...prev, ...accepted]);
    }
    if (commentFileInputRef.current) commentFileInputRef.current.value = "";
  };

  const handleReplyFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const accepted = validateSelectedFiles(files);
    if (accepted.length > 0) {
      setReplyFiles((prev) => [...prev, ...accepted]);
    }
    if (replyFileInputRef.current) replyFileInputRef.current.value = "";
  };

  const removeCommentFile = (index: number) => {
    setCommentFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const removeReplyFile = (index: number) => {
    setReplyFiles((prev) => prev.filter((_, i) => i !== index));
  };

  type CommentNode = ForumPostComment & { children: CommentNode[] };
  const commentTree: CommentNode[] = useMemo(() => {
    if (!post?.comments?.length) return [];
    const byId = new Map<string, CommentNode>();
    post.comments.forEach((c) => {
      byId.set(c.id, { ...c, children: [] });
    });
    const roots: CommentNode[] = [];
    byId.forEach((node) => {
      if (node.parent_comment_id && byId.has(node.parent_comment_id)) {
        byId.get(node.parent_comment_id)!.children.push(node);
      } else {
        roots.push(node);
      }
    });
    return roots;
  }, [post?.comments]);

  const renderAttachments = (attachments?: ForumPostCommentAttachment[]) => {
    if (!attachments || attachments.length === 0) return null;
    const imageAttachments = attachments.filter((att) => isImage(att.mime_type));
    const pdfAttachments = attachments.filter((att) => isPdfAttachment(att.mime_type));
    const fileAttachments = attachments.filter(
      (att) => !isImage(att.mime_type) && !isPdfAttachment(att.mime_type)
    );
    return (
      <div className="mt-2 space-y-2">
        {imageAttachments.length > 0 && (
          <AttachmentImageCarousel
            attachments={imageAttachments}
            maxHeightClassName="max-h-[260px]"
          />
        )}
        {pdfAttachments.length > 0 && (
          <AttachmentPdfCarousel
            attachments={pdfAttachments}
            viewerHeightClassName="h-[480px]"
          />
        )}
        {fileAttachments.map((att) => (
          <a
            key={att.id}
            href={buildAttachmentUrl(att.file_path)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-lg bg-muted px-2 py-1 text-xs hover:bg-muted/80 transition-colors"
          >
            <FileText className="size-3 text-muted-foreground" />
            <span className="flex-1 truncate">{att.file_name}</span>
            <Download className="size-3 text-muted-foreground" />
          </a>
        ))}
      </div>
    );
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

  if (loading) {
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

  if (error || !post) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
        <div className="container mx-auto px-4 py-12">
          <p className="text-destructive">{error ?? "Post not found"}</p>
          <Link href="/forum" className="mt-4 inline-block">
            <Button variant="outline" className="rounded-xl">
              Back to forum
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto max-w-3xl px-4 py-12">
        <Link
          href="/forum"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Back to forum
        </Link>

        {/* Post */}
        <article className="mt-6 flex gap-4 rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-sm">
          <div className="flex flex-col items-center gap-0 py-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-muted-foreground hover:text-primary"
              onClick={() => handlePostVote(post.user_vote === 1 ? 0 : 1)}
            >
              <ChevronUp
                className={`size-5 ${
                  post.user_vote === 1 ? "text-primary fill-primary" : ""
                }`}
              />
            </Button>
            <span className="min-w-[2rem] text-center text-sm font-medium tabular-nums">
              {post.score}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-muted-foreground hover:text-primary"
              onClick={() => handlePostVote(post.user_vote === -1 ? 0 : -1)}
            >
              <ChevronDown
                className={`size-5 ${
                  post.user_vote === -1 ? "text-primary fill-primary" : ""
                }`}
              />
            </Button>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-2xl font-bold text-rust-brown-900">
                {post.title}
              </h1>
              {currentUserId === post.author_id && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setPendingDeletePost(true)}
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {post.author && (
                <span className="flex items-center gap-1">
                  <User className="size-4" />
                  {post.author.username}
                </span>
              )}
              <span>{formatDate(post.created_at)}</span>
              {post.community && (
                <Link
                  href={`/forum/c/${post.community.slug}`}
                  className="rounded-full bg-soft-peach px-2 py-0.5 text-xs hover:bg-soft-peach/80"
                >
                  c/{post.community.slug}
                </Link>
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

          {/* Content */}
          <div className="mt-6">
            {post.content ? (
              <div
                className="prose prose-sm max-w-none text-foreground prose-headings:text-rust-brown-900 prose-p:text-foreground prose-strong:text-rust-brown-900 prose-em:text-foreground prose-a:text-primary"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content) }}
              />
            ) : (
              <p className="text-muted-foreground">No content.</p>
            )}
          </div>

          {/* Attachments */}
          {post.attachments && post.attachments.length > 0 && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-rust-brown-800">
                Attachments
              </h3>
              <div className="mt-3 space-y-3">
                {post.attachments.some((att) => isImage(att.mime_type)) && (
                  <AttachmentImageCarousel
                    attachments={post.attachments.filter((att) => isImage(att.mime_type))}
                    maxHeightClassName="max-h-[500px]"
                  />
                )}
                {post.attachments.some((att) => isPdfAttachment(att.mime_type)) && (
                  <AttachmentPdfCarousel
                    attachments={post.attachments.filter((att) => isPdfAttachment(att.mime_type))}
                    viewerHeightClassName="h-[680px]"
                  />
                )}
                {post.attachments
                  .filter(
                    (att) =>
                      !isImage(att.mime_type) && !isPdfAttachment(att.mime_type)
                  )
                  .map((att) => (
                    <a
                      key={att.id}
                      href={buildAttachmentUrl(att.file_path)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 rounded-xl border border-rust-brown-200 p-3 text-sm hover:bg-muted transition-colors"
                    >
                      <FileText className="size-8 text-muted-foreground" />
                      <div className="flex-1">
                        <span className="font-medium text-foreground">
                          {att.file_name}
                        </span>
                        <div className="text-xs text-muted-foreground">
                          {att.mime_type} &middot;{" "}
                          {(att.file_size / 1024).toFixed(0)} KB
                        </div>
                      </div>
                      <Download className="size-4 text-muted-foreground" />
                    </a>
                  ))}
              </div>
            </div>
          )}
          </div>
        </article>

        {/* Comments section */}
        <section className="mt-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-rust-brown-900">
            <MessageSquare className="size-5" />
            Comments ({post.comment_count})
          </h2>

          {/* Add comment */}
          <form onSubmit={handleAddComment} className="mt-4 space-y-2">
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment..."
              rows={3}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm resize-none"
            />
            <input
              ref={commentFileInputRef}
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              multiple
              className="hidden"
              onChange={handleCommentFileSelect}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl gap-1"
                onClick={() => commentFileInputRef.current?.click()}
              >
                <Paperclip className="size-4" />
                Attach
              </Button>
              {commentFiles.map((file, i) => (
                <div
                  key={`${file.name}-${i}`}
                  className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1 text-xs"
                >
                  <span className="max-w-[140px] truncate">{file.name}</span>
                  <button type="button" onClick={() => removeCommentFile(i)}>
                    <span className="sr-only">Remove attachment {file.name}</span>
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              <Button
                type="submit"
                size="sm"
                className="ml-auto rounded-xl bg-primary hover:bg-rust-brown-600"
                disabled={!commentText.trim() || commentSubmitting}
              >
                {commentSubmitting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </Button>
            </div>
          </form>

          {/* Comments list */}
          <div className="mt-4 space-y-3">
            {post.comments.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No comments yet. Be the first!
              </p>
            ) : (
              commentTree.map((comment) => (
                <CommentNodeView
                  key={comment.id}
                  node={comment}
                  depth={0}
                  onVote={handleCommentVote}
                  onDeleteComment={() => void handleDeleteComment()}
                  onRequestDeleteComment={(commentId) => setPendingDeleteCommentId(commentId)}
                  currentUserId={currentUserId}
                  onReply={() => setReplyFor(comment.id)}
                  replyFor={replyFor}
                  replyText={replyText}
                  setReplyText={setReplyText}
                  handleAddReply={handleAddReply}
                  replyFiles={replyFiles}
                  handleReplyFileSelect={handleReplyFileSelect}
                  removeReplyFile={removeReplyFile}
                  replyFileInputRef={replyFileInputRef}
                  setReplyFor={setReplyFor}
                  commentSubmitting={commentSubmitting}
                  renderAttachments={renderAttachments}
                  formatDate={formatDate}
                />
              ))
            )}
          </div>
        </section>
      </div>
      <ConfirmationDialog
        open={pendingDeletePost}
        onOpenChange={setPendingDeletePost}
        title="Delete post"
        description="Are you sure you want to delete this post?"
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={handleDeletePost}
      />
      <ConfirmationDialog
        open={pendingDeleteCommentId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteCommentId(null);
        }}
        title="Delete comment"
        description="Are you sure you want to delete this comment?"
        confirmLabel="Delete"
        destructive
        loading={deleteSubmitting}
        onConfirm={handleDeleteComment}
      />
    </div>
  );
}

type CommentNode = ForumPostComment & { children: CommentNode[] };

function CommentNodeView({
  node,
  depth,
  onVote,
  onDeleteComment,
  onRequestDeleteComment,
  currentUserId,
  onReply,
  replyFor,
  replyText,
  setReplyText,
  handleAddReply,
  replyFiles,
  handleReplyFileSelect,
  removeReplyFile,
  replyFileInputRef,
  setReplyFor,
  commentSubmitting,
  renderAttachments,
  formatDate,
}: {
  node: CommentNode;
  depth: number;
  onVote: (comment: ForumPostComment, value: 1 | -1 | 0) => void;
  onDeleteComment: () => void;
  onRequestDeleteComment: (commentId: string) => void;
  currentUserId: string | null;
  onReply: () => void;
  replyFor: string | null;
  replyText: string;
  setReplyText: (value: string) => void;
  handleAddReply: (e: React.FormEvent) => void;
  replyFiles: File[];
  handleReplyFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  removeReplyFile: (index: number) => void;
  replyFileInputRef: React.RefObject<HTMLInputElement | null>;
  setReplyFor: (id: string | null) => void;
  commentSubmitting: boolean;
  renderAttachments: (attachments?: ForumPostCommentAttachment[]) => React.ReactNode;
  formatDate: (s: string) => string;
}) {
  const indent = Math.min(depth * 20, 80);
  return (
    <div className="space-y-2">
      <div
        className="flex gap-2 rounded-xl border border-rust-brown-200 bg-card p-3"
        style={{ marginLeft: indent }}
      >
        <div className="flex flex-col items-center gap-0">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 rounded text-muted-foreground hover:text-primary"
            onClick={() => onVote(node, node.user_vote === 1 ? 0 : 1)}
          >
            <ChevronUp
              className={`size-3.5 ${node.user_vote === 1 ? "text-primary fill-primary" : ""}`}
            />
          </Button>
          <span className="min-w-[1.25rem] text-center text-xs font-medium tabular-nums">
            {node.score}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 rounded text-muted-foreground hover:text-primary"
            onClick={() => onVote(node, node.user_vote === -1 ? 0 : -1)}
          >
            <ChevronDown
              className={`size-3.5 ${node.user_vote === -1 ? "text-primary fill-primary" : ""}`}
            />
          </Button>
        </div>
        <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {node.author && (
            <span className="flex items-center gap-1 font-medium text-foreground">
              <User className="size-3" />
              {node.author.username}
            </span>
          )}
          <span className="text-xs">{formatDate(node.created_at)}</span>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">
          {node.content}
        </p>
        {renderAttachments(node.attachments)}
        <div className="mt-2 flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-muted-foreground"
            onClick={onReply}
          >
            Reply
          </Button>
          {currentUserId === node.author_id && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground hover:text-destructive"
              onClick={() => onRequestDeleteComment(node.id)}
            >
              <Trash2 className="size-3" />
            </Button>
          )}
        </div>
        {replyFor === node.id && (
          <form onSubmit={handleAddReply} className="mt-2 space-y-2">
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write a reply..."
              rows={2}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm resize-none"
            />
            <input
              ref={replyFileInputRef}
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              multiple
              className="hidden"
              onChange={handleReplyFileSelect}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl gap-1"
                onClick={() => replyFileInputRef.current?.click()}
              >
                <Paperclip className="size-4" />
                Attach
              </Button>
              {replyFiles.map((file, i) => (
                <div
                  key={`${file.name}-${i}`}
                  className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1 text-xs"
                >
                  <span className="max-w-[140px] truncate">{file.name}</span>
                  <button type="button" onClick={() => removeReplyFile(i)}>
                    <span className="sr-only">Remove attachment {file.name}</span>
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              <div className="ml-auto flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={() => setReplyFor(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="rounded-xl bg-primary hover:bg-rust-brown-600"
                  disabled={!replyText.trim() || commentSubmitting}
                >
                  {commentSubmitting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                </Button>
              </div>
            </div>
          </form>
        )}
        </div>
      </div>
      {node.children.length > 0 && (
        <div className="space-y-2">
          {node.children.map((child) => (
            <CommentNodeView
              key={child.id}
              node={child}
              depth={depth + 1}
              onVote={onVote}
              onDeleteComment={onDeleteComment}
              onRequestDeleteComment={onRequestDeleteComment}
              currentUserId={currentUserId}
              onReply={() => setReplyFor(child.id)}
              replyFor={replyFor}
              replyText={replyText}
              setReplyText={setReplyText}
              handleAddReply={handleAddReply}
              replyFiles={replyFiles}
              handleReplyFileSelect={handleReplyFileSelect}
              removeReplyFile={removeReplyFile}
              replyFileInputRef={replyFileInputRef}
              setReplyFor={setReplyFor}
              commentSubmitting={commentSubmitting}
              renderAttachments={renderAttachments}
              formatDate={formatDate}
            />
          ))}
        </div>
      )}
    </div>
  );
}
