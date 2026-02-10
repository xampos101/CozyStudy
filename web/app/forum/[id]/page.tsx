"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Loader2,
  Heart,
  User,
  ArrowLeft,
  FileText,
  Download,
  MessageSquare,
  Send,
  Paperclip,
  X,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo-context";
import {
  getForumPost,
  toggleForumLike,
  createForumComment,
  uploadForumCommentAttachment,
  toggleForumCommentLike,
  deleteForumPost,
  deleteForumComment,
  getMe,
  type ForumPostPublic,
  type ForumPostComment,
  type ForumPostCommentAttachment,
} from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export default function ForumPostPage() {
  const params = useParams();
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

  const handleToggleLike = async () => {
    if (!post || isDemoMode) return;
    try {
      const res = await toggleForumLike(post.id);
      setPost((p) =>
        p
          ? {
              ...p,
              liked_by_user: res.liked,
              like_count: p.like_count + (res.liked ? 1 : -1),
            }
          : null
      );
    } catch {
      // ignore
    }
  };

  const handleToggleCommentLike = async (comment: ForumPostComment) => {
    if (isDemoMode) return;
    try {
      const res = await toggleForumCommentLike(comment.id);
      setPost((p) => {
        if (!p) return null;
        return {
          ...p,
          comments: p.comments.map((c) =>
            c.id === comment.id
              ? {
                  ...c,
                  liked_by_user: res.liked,
                  like_count: c.like_count + (res.liked ? 1 : -1),
                }
              : c
          ),
        };
      });
    } catch {
      // ignore
    }
  };

  const uploadCommentFiles = async (
    commentId: string,
    files: File[]
  ): Promise<ForumPostCommentAttachment[]> => {
    const uploaded: ForumPostCommentAttachment[] = [];
    let failed = 0;
    for (const file of files) {
      try {
        const att = await uploadForumCommentAttachment(commentId, file);
        uploaded.push(att);
      } catch {
        failed += 1;
      }
    }
    if (failed > 0) {
      setError("Some attachments failed to upload.");
    }
    return uploaded;
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !commentText.trim() || isDemoMode) return;
    setCommentSubmitting(true);
    try {
      const comment = await createForumComment(post.id, commentText.trim());
      const attachments = await uploadCommentFiles(comment.id, commentFiles);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add comment");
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
      const attachments = await uploadCommentFiles(comment.id, replyFiles);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add reply");
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    if (!confirm("Delete this post?")) return;
    try {
      await deleteForumPost(post.id);
      window.location.href = "/forum";
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete post");
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!confirm("Delete this comment?")) return;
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete comment");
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
    const files = e.target.files;
    if (!files) return;
    setCommentFiles((prev) => [...prev, ...Array.from(files)]);
    if (commentFileInputRef.current) commentFileInputRef.current.value = "";
  };

  const handleReplyFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    setReplyFiles((prev) => [...prev, ...Array.from(files)]);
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
    return (
      <div className="mt-2 space-y-2">
        {attachments.map((att) => (
          <a
            key={att.id}
            href={`${API_BASE}/uploads/${att.file_path}`}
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
        <article className="mt-6 rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <h1 className="text-2xl font-bold text-rust-brown-900">
              {post.title}
            </h1>
            {currentUserId === post.author_id && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
                onClick={handleDeletePost}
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
            <span className="rounded-full bg-soft-peach px-2 py-0.5 text-xs capitalize">
              {post.category}
            </span>
            {post.note_id && (
              <span className="rounded-full bg-tea-green/50 px-2 py-0.5 text-xs">
                From note
              </span>
            )}
          </div>

          {/* Like */}
          <div className="mt-4">
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 text-muted-foreground"
              onClick={handleToggleLike}
            >
              <Heart
                className={`size-4 ${
                  post.liked_by_user
                    ? "fill-destructive text-destructive"
                    : ""
                }`}
              />
              {post.like_count} {post.like_count === 1 ? "like" : "likes"}
            </Button>
          </div>

          {/* Content */}
          <div className="mt-6">
            {post.content ? (
              <div className="whitespace-pre-wrap text-foreground">
                {post.content}
              </div>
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
                {post.attachments.map((att) =>
                  isImage(att.mime_type) ? (
                    <div key={att.id} className="rounded-xl overflow-hidden border border-rust-brown-200">
                      <img
                        src={`${API_BASE}/uploads/${att.file_path}`}
                        alt={att.file_name}
                        className="max-h-[500px] w-full object-contain bg-muted"
                      />
                      <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
                        <span>{att.file_name}</span>
                        <a
                          href={`${API_BASE}/uploads/${att.file_path}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 hover:text-foreground"
                        >
                          <Download className="size-3" />
                          Download
                        </a>
                      </div>
                    </div>
                  ) : (
                    <a
                      key={att.id}
                      href={`${API_BASE}/uploads/${att.file_path}`}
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
                  )
                )}
              </div>
            </div>
          )}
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
                  onToggleLike={handleToggleCommentLike}
                  onDeleteComment={handleDeleteComment}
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
    </div>
  );
}

type CommentNode = ForumPostComment & { children: CommentNode[] };

function CommentNodeView({
  node,
  depth,
  onToggleLike,
  onDeleteComment,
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
  onToggleLike: (comment: ForumPostComment) => void;
  onDeleteComment: (commentId: string) => void;
  currentUserId: string | null;
  onReply: () => void;
  replyFor: string | null;
  replyText: string;
  setReplyText: (value: string) => void;
  handleAddReply: (e: React.FormEvent) => void;
  replyFiles: File[];
  handleReplyFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  removeReplyFile: (index: number) => void;
  replyFileInputRef: React.RefObject<HTMLInputElement>;
  setReplyFor: (id: string | null) => void;
  commentSubmitting: boolean;
  renderAttachments: (attachments?: ForumPostCommentAttachment[]) => React.ReactNode;
  formatDate: (s: string) => string;
}) {
  const indent = Math.min(depth * 16, 64);
  return (
    <div className="space-y-2">
      <div
        className="rounded-xl border border-rust-brown-200 bg-card p-4"
        style={{ marginLeft: indent }}
      >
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
            className="h-7 gap-1 text-xs text-muted-foreground"
            onClick={() => onToggleLike(node)}
          >
            <Heart
              className={`size-3 ${
                node.liked_by_user ? "fill-destructive text-destructive" : ""
              }`}
            />
            {node.like_count}
          </Button>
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
              onClick={() => onDeleteComment(node.id)}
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
      {node.children.length > 0 && (
        <div className="space-y-2">
          {node.children.map((child) => (
            <CommentNodeView
              key={child.id}
              node={child}
              depth={depth + 1}
              onToggleLike={onToggleLike}
              onDeleteComment={onDeleteComment}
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
