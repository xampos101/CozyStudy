"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  MessageCircle,
  Plus,
  Send,
  Users,
  Loader2,
  Pencil,
  ImagePlus,
  UserPlus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  getMe,
  listConversations,
  listMessages,
  sendMessage,
  getConversation,
  createConversation,
  updateConversation,
  addParticipant,
  removeParticipant,
  uploadConversationImage,
  listFriends,
  type ConversationPublic,
  type MessagePublic,
  type FriendPublic,
} from "@/lib/api";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

function conversationDisplayName(conv: ConversationPublic, currentUserId: string): string {
  if (conv.type === "group" && conv.name) return conv.name;
  const other = conv.participants?.find((p) => p.user_id !== currentUserId);
  return other?.user?.username ?? "Unknown";
}

function conversationImageUrl(conv: ConversationPublic, currentUserId: string): string | null {
  if (conv.type === "group" && conv.image_url) {
    return `${API_BASE}/uploads/${conv.image_url}`;
  }
  const other = conv.participants?.find((p) => p.user_id !== currentUserId);
  const url = other?.user?.avatar_url ?? null;
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return `${API_BASE}/uploads/${url}`;
}

export default function MessagesPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationPublic[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessagePublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sendContent, setSendContent] = useState("");
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatType, setNewChatType] = useState<"dm" | "group">("dm");
  const [newChatGroupName, setNewChatGroupName] = useState("");
  const [selectedFriendForDm, setSelectedFriendForDm] = useState<string | null>(null);
  const [selectedFriendsForGroup, setSelectedFriendsForGroup] = useState<Set<string>>(new Set());
  const [friends, setFriends] = useState<FriendPublic[]>([]);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [editNameOpen, setEditNameOpen] = useState(false);
  const [editNameValue, setEditNameValue] = useState("");
  const [manageMembersOpen, setManageMembersOpen] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);

  const selectedConv = conversations.find((c) => c.id === selectedId);
  const isCreator = selectedConv?.creator_id === currentUserId;

  useEffect(() => {
    getMe()
      .then((u) => setCurrentUserId(u.id))
      .catch(() => {
        setCurrentUserId(null);
        router.replace("/");
      });
  }, [router]);

  const fetchConversations = useCallback(async () => {
    try {
      const list = await listConversations();
      setConversations(list);
    } catch {
      setConversations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUserId == null) return;
    setLoading(true);
    fetchConversations();
  }, [currentUserId, fetchConversations]);

  useEffect(() => {
    if (!selectedId || !currentUserId) {
      setMessages([]);
      return;
    }
    setMessagesLoading(true);
    listMessages(selectedId, 50)
      .then(setMessages)
      .catch(() => setMessages([]))
      .finally(() => setMessagesLoading(false));
  }, [selectedId, currentUserId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (newChatOpen) {
      listFriends().then(setFriends).catch(() => setFriends([]));
    }
  }, [newChatOpen]);

  async function handleSend() {
    const content = sendContent.trim();
    if (!selectedId || !content || sending) return;
    setSending(true);
    try {
      const msg = await sendMessage(selectedId, content);
      setMessages((prev) => [...prev, msg]);
      setSendContent("");
      fetchConversations();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to send", "error");
    } finally {
      setSending(false);
    }
  }

  async function handleCreateConversation() {
    if (!currentUserId) return;
    setCreateSubmitting(true);
    try {
      if (newChatType === "dm") {
        if (!selectedFriendForDm) {
          showToast("Select a friend", "error");
          setCreateSubmitting(false);
          return;
        }
        const conv = await createConversation({
          type: "dm",
          other_user_id: selectedFriendForDm,
        });
        setConversations((prev) => [conv, ...prev]);
        setSelectedId(conv.id);
        setNewChatOpen(false);
        setSelectedFriendForDm(null);
      } else {
        const name = newChatGroupName.trim() || "Group";
        const conv = await createConversation({
          type: "group",
          name,
          participant_user_ids: Array.from(selectedFriendsForGroup),
        });
        setConversations((prev) => [conv, ...prev]);
        setSelectedId(conv.id);
        setNewChatOpen(false);
        setNewChatGroupName("");
        setSelectedFriendsForGroup(new Set());
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to create", "error");
    } finally {
      setCreateSubmitting(false);
    }
  }

  async function handleUpdateName() {
    if (!selectedId || !isCreator) return;
    const name = editNameValue.trim();
    if (!name) return;
    try {
      const updated = await updateConversation(selectedId, { name });
      setConversations((prev) => prev.map((c) => (c.id === selectedId ? updated : c)));
      setEditNameOpen(false);
      setEditNameValue(selectedConv?.name ?? "");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to update name", "error");
    }
  }

  async function handleUploadImage(file: File) {
    if (!selectedId || !isCreator) return;
    setImageUploading(true);
    try {
      const updated = await uploadConversationImage(selectedId, file);
      setConversations((prev) => prev.map((c) => (c.id === selectedId ? updated : c)));
      showToast("Image updated", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Upload failed", "error");
    } finally {
      setImageUploading(false);
    }
  }

  async function handleAddParticipant(userId: string) {
    if (!selectedId || !isCreator) return;
    try {
      const updated = await addParticipant(selectedId, userId);
      setConversations((prev) => prev.map((c) => (c.id === selectedId ? updated : c)));
      setManageMembersOpen(false);
      showToast("Member added", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to add", "error");
    }
  }

  async function handleRemoveParticipant(userId: string) {
    if (!selectedId) return;
    try {
      await removeParticipant(selectedId, userId);
      const updated = await getConversation(selectedId);
      setConversations((prev) => prev.map((c) => (c.id === selectedId ? updated : c)));
      if (userId === currentUserId) {
        setSelectedId(null);
      }
      setManageMembersOpen(false);
      showToast("Member removed", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to remove", "error");
    }
  }

  if (currentUserId === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-6rem)] overflow-hidden rounded-lg border border-border bg-card">
      {/* Left: conversation list */}
      <aside className="flex w-80 shrink-0 flex-col border-r border-border">
        <div className="flex items-center justify-between gap-2 border-b border-border p-3">
          <h2 className="font-semibold text-foreground">Messages</h2>
          <Button
            size="sm"
            className="rounded-lg"
            onClick={() => {
              setNewChatType("dm");
              setNewChatOpen(true);
            }}
          >
            <Plus className="size-4" />
            New chat
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center p-4">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : conversations.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No conversations yet. Start a new chat.</p>
          ) : (
            <ul className="divide-y divide-border">
              {conversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50 ${
                      selectedId === c.id ? "bg-muted" : ""
                    }`}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
                      {conversationImageUrl(c, currentUserId!) ? (
                        <img
                          src={conversationImageUrl(c, currentUserId!)!}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        <Users className="size-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {conversationDisplayName(c, currentUserId!)}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.last_message
                          ? c.last_message.sender_id === currentUserId
                            ? `You: ${c.last_message.content}`
                            : c.last_message.content
                          : "No messages"}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Right: active conversation or placeholder */}
      <main className="flex min-w-0 flex-1 flex-col">
        {!selectedConv ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
            <MessageCircle className="size-12" />
            <p className="text-sm">Select a conversation or start a new chat.</p>
          </div>
        ) : (
          <>
            {/* Header */}
            <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex size-10 shrink-0 overflow-hidden rounded-full bg-muted">
                  {conversationImageUrl(selectedConv, currentUserId!) ? (
                    <img
                      src={conversationImageUrl(selectedConv, currentUserId!)!}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <Users className="size-10 p-2 text-muted-foreground" />
                  )}
                </div>
                <div>
                  <p className="font-semibold text-foreground">
                    {conversationDisplayName(selectedConv, currentUserId!)}
                  </p>
                  {selectedConv.type === "group" && (
                    <p className="text-xs text-muted-foreground">
                      {selectedConv.participants?.length ?? 0} members
                    </p>
                  )}
                </div>
              </div>
              {selectedConv.type === "group" && isCreator && (
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="rounded-lg"
                    onClick={() => {
                      setEditNameValue(selectedConv.name ?? "");
                      setEditNameOpen(true);
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <label className="cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={imageUploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadImage(f);
                        e.target.value = "";
                      }}
                    />
                    <Button size="sm" variant="ghost" className="rounded-lg" asChild>
                      <span>
                        <ImagePlus className="size-4" />
                      </span>
                    </Button>
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="rounded-lg"
                    onClick={() => setManageMembersOpen(true)}
                  >
                    <UserPlus className="size-4" />
                  </Button>
                </div>
              )}
            </header>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4">
              {messagesLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.sender_id === currentUserId ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2 ${
                          msg.sender_id === currentUserId
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground"
                        }`}
                      >
                        {selectedConv.type === "group" && msg.sender_id !== currentUserId && (
                          <p className="text-xs font-medium opacity-90">
                            {msg.sender?.username ?? msg.sender_id}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap break-words text-sm">{msg.content}</p>
                        <p className="mt-1 text-right text-xs opacity-70">
                          {new Date(msg.created_at).toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Input */}
            <div className="border-t border-border p-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
              >
                <Input
                  placeholder="Type a message..."
                  value={sendContent}
                  onChange={(e) => setSendContent(e.target.value)}
                  className="flex-1 rounded-xl"
                  disabled={sending}
                />
                <Button type="submit" size="icon" className="rounded-xl" disabled={sending || !sendContent.trim()}>
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                </Button>
              </form>
            </div>
          </>
        )}
      </main>
      {/* New chat modal */}
      <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New chat</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Button
                variant={newChatType === "dm" ? "default" : "outline"}
                size="sm"
                className="rounded-lg"
                onClick={() => setNewChatType("dm")}
              >
                Direct message
              </Button>
              <Button
                variant={newChatType === "group" ? "default" : "outline"}
                size="sm"
                className="rounded-lg"
                onClick={() => setNewChatType("group")}
              >
                Group
              </Button>
            </div>
            {newChatType === "dm" ? (
              <div>
                <Label className="text-muted-foreground">Select a friend</Label>
                <select
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  value={selectedFriendForDm ?? ""}
                  onChange={(e) => setSelectedFriendForDm(e.target.value || null)}
                >
                  <option value="">Choose...</option>
                  {friends.map((f) => (
                    <option key={f.user.id} value={f.user.id}>
                      {f.user.username}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <Label className="text-muted-foreground">Group name</Label>
                  <Input
                    className="mt-1 rounded-lg"
                    value={newChatGroupName}
                    onChange={(e) => setNewChatGroupName(e.target.value)}
                    placeholder="My group"
                  />
                </div>
                <div>
                  <Label className="text-muted-foreground">Add friends</Label>
                  <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-input p-2">
                    {friends.map((f) => (
                      <li key={f.user.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id={`group-${f.user.id}`}
                          checked={selectedFriendsForGroup.has(f.user.id)}
                          onChange={(e) => {
                            setSelectedFriendsForGroup((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(f.user.id);
                              else next.delete(f.user.id);
                              return next;
                            });
                          }}
                        />
                        <label htmlFor={`group-${f.user.id}`} className="cursor-pointer text-sm">
                          {f.user.username}
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewChatOpen(false)} className="rounded-lg">
              Cancel
            </Button>
            <Button
              className="rounded-lg"
              onClick={() => handleCreateConversation()}
              disabled={createSubmitting || (newChatType === "dm" && !selectedFriendForDm)}
            >
              {createSubmitting ? <Loader2 className="size-4 animate-spin" /> : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit group name */}
      <Dialog open={editNameOpen} onOpenChange={setEditNameOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit group name</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Input
              value={editNameValue}
              onChange={(e) => setEditNameValue(e.target.value)}
              placeholder="Group name"
              className="rounded-lg"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditNameOpen(false)} className="rounded-lg">
              Cancel
            </Button>
            <Button onClick={handleUpdateName} className="rounded-lg" disabled={!editNameValue.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage members */}
      <Dialog open={manageMembersOpen} onOpenChange={setManageMembersOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manage members</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">Current members</p>
            <ul className="max-h-48 space-y-2 overflow-y-auto">
              {selectedConv?.participants?.map((p) => (
                <li key={p.user_id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2">
                  <span className="text-sm font-medium">{p.user?.username ?? p.user_id}</span>
                  {(isCreator && p.user_id !== currentUserId) || p.user_id === currentUserId ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-lg text-destructive hover:text-destructive"
                      onClick={() => handleRemoveParticipant(p.user_id)}
                    >
                      {p.user_id === currentUserId ? "Leave" : <Trash2 className="size-4" />}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            {isCreator && (
              <>
                <p className="text-sm text-muted-foreground">Add a friend</p>
                <AddMemberSelect
                  currentParticipantIds={new Set(selectedConv.participants?.map((p) => p.user_id) ?? [])}
                  onAdd={handleAddParticipant}
                />
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddMemberSelect({
  currentParticipantIds,
  onAdd,
}: Readonly<{
  currentParticipantIds: Set<string>;
  onAdd: (userId: string) => void;
}>) {
  const [friends, setFriends] = useState<FriendPublic[]>([]);
  const [selected, setSelected] = useState<string>("");

  useEffect(() => {
    listFriends().then(setFriends).catch(() => setFriends([]));
  }, []);

  const canAdd = friends.filter((f) => !currentParticipantIds.has(f.user.id));

  return (
    <div className="flex gap-2">
      <select
        className="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm"
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
      >
        <option value="">Select friend to add...</option>
        {canAdd.map((f) => (
          <option key={f.user.id} value={f.user.id}>
            {f.user.username}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        className="rounded-lg"
        disabled={!selected}
        onClick={() => {
          if (selected) {
            onAdd(selected);
            setSelected("");
          }
        }}
      >
        Add
      </Button>
    </div>
  );
}
