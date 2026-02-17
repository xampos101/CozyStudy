/**
 * API client for CozyStudy backend.
 * Uses credentials: 'include' so HttpOnly cookies are sent and stored automatically.
 * Sends X-CSRF-Token header for state-changing requests (POST/PUT/PATCH/DELETE).
 */

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/+$/,
  ""
);
const NOTEBOOKLM_PROXY_MODE = (process.env.NEXT_PUBLIC_NOTEBOOKLM_PROXY ?? "false") === "true";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);
let resolvedApiBase: string | null = null;

function getPinnedApiBase(): string {
  if (globalThis.window === undefined) return API_BASE;
  const frontendHost = globalThis.window.location.hostname;
  if (!LOOPBACK_HOSTS.has(frontendHost)) return API_BASE;
  try {
    const parsed = new URL(API_BASE);
    if (!LOOPBACK_HOSTS.has(parsed.hostname)) return API_BASE;
    parsed.hostname = frontendHost;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return API_BASE;
  }
}

function getLoopbackFallbackBase(base: string): string | null {
  if (base.includes("localhost:")) {
    return base.replace("localhost:", "127.0.0.1:");
  }
  if (base.includes("127.0.0.1:")) {
    return base.replace("127.0.0.1:", "localhost:");
  }
  return null;
}

function getCandidateApiBases(): string[] {
  const primary = resolvedApiBase ?? getPinnedApiBase();
  const fallback = getLoopbackFallbackBase(primary);
  if (!fallback) return [primary];
  return [primary, fallback];
}

async function fetchWithBaseFallback(
  path: string,
  init: RequestInit
): Promise<Response> {
  const bases = getCandidateApiBases();
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${path}`, init);
      resolvedApiBase = base;
      return response;
    } catch (error) {
      if (error instanceof TypeError) {
        continue;
      }
      throw error;
    }
  }
  throw new Error(
    "Cannot reach the server. Check backend status and NEXT_PUBLIC_API_URL."
  );
}

/** Paths exempt from CSRF (login, register, refresh, OAuth callbacks). */
const CSRF_EXEMPT_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/spotify/authorize",
  "/api/v1/spotify/callback",
];
const AUTH_RETRY_EXEMPT_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
];
let refreshInFlight: Promise<boolean> | null = null;

function getCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const re = /csrf_token=([^;]+)/;
  const match = re.exec(document.cookie);
  return match ? decodeURIComponent(match[1].trim()) : null;
}

function canRetryAuth(path: string): boolean {
  return !AUTH_RETRY_EXEMPT_PATHS.some((exempt) => path.startsWith(exempt));
}

function buildJsonHeaders(path: string, options: RequestInit): Record<string, string> {
  const method = (options.method ?? "GET").toUpperCase();
  const isStateChanging = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const needsCsrf =
    isStateChanging &&
    !CSRF_EXEMPT_PATHS.some((exempt) => path.startsWith(exempt));

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers instanceof Headers
      ? Object.fromEntries(options.headers.entries())
      : (options.headers as Record<string, string>) ?? {}),
  };

  if (needsCsrf) {
    const csrf = getCsrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }

  return headers;
}

function buildMultipartHeaders(path: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const csrfRequired = !CSRF_EXEMPT_PATHS.some((exempt) => path.startsWith(exempt));
  if (csrfRequired) {
    const csrf = getCsrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  return headers;
}

async function refreshSessionIfNeeded(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetchWithBaseFallback("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        credentials: "include",
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function uploadWithAuthRetry(path: string, formData: FormData): Promise<Response> {
  const execute = () =>
    fetchWithBaseFallback(path, {
      method: "POST",
      headers: buildMultipartHeaders(path),
      body: formData,
      credentials: "include",
    });

  let res = await execute();
  if (res.status === 401 && canRetryAuth(path)) {
    const refreshed = await refreshSessionIfNeeded();
    if (refreshed) res = await execute();
  }
  return res;
}

export interface UserPublic {
  id: string;
  email: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserPublic;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const execute = async () => {
    const headers = buildJsonHeaders(path, options);
    const res = await fetchWithBaseFallback(path, {
      ...options,
      headers,
      credentials: "include",
    });
    const data = (await res.json().catch(() => ({}))) as T | ApiError;
    return { res, data };
  };

  let { res, data } = await execute();
  if (res.status === 401 && canRetryAuth(path)) {
    const refreshed = await refreshSessionIfNeeded();
    if (refreshed) {
      ({ res, data } = await execute());
    }
  }

  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Request failed: ${res.status}`);
  }

  return data as T;
}

/**
 * Authenticated POST that returns response body as Blob (e.g. for audio/file download).
 */
async function requestBlob(
  path: string,
  options: { method?: string; body?: string; headers?: Record<string, string> } = {}
): Promise<Blob> {
  const execute = async (): Promise<Response> => {
    const headers = buildJsonHeaders(path, {
      method: options.method ?? "POST",
      body: options.body,
      headers: options.headers,
    });
    return fetchWithBaseFallback(path, {
      method: options.method ?? "POST",
      headers: { ...headers, ...options.headers },
      body: options.body,
      credentials: "include",
    });
  };

  let res = await execute();
  if (res.status === 401 && canRetryAuth(path)) {
    const refreshed = await refreshSessionIfNeeded();
    if (refreshed) res = await execute();
  }

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as ApiError;
    throw new Error(data?.error?.message ?? `Request failed: ${res.status}`);
  }
  return res.blob();
}

/**
 * Generate a two-host podcast MP3 from script text (edge-tts multilingual voices).
 * Returns the audio blob for playback or download.
 */
export async function generatePodcastAudio(script: string): Promise<Blob> {
  return requestBlob("/api/v1/audio/podcast", {
    method: "POST",
    body: JSON.stringify({ script }),
  });
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  username: string;
  password: string;
  full_name?: string | null;
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  return request<AuthResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function register(payload: RegisterPayload): Promise<AuthResponse> {
  return request<AuthResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function refresh(): Promise<AuthResponse> {
  return request<AuthResponse>("/api/v1/auth/refresh", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function getMe(): Promise<UserPublic> {
  return request<UserPublic>("/api/v1/users/me");
}

export async function logout(): Promise<{ status: string }> {
  return request<{ status: string }>("/api/v1/auth/logout", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export interface RoomParticipant {
  id: string;
  username: string;
  full_name: string | null;
  is_online: boolean;
}

export interface RoomPublic {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  max_participants: number;
  is_public: boolean;
  room_code: string;
  study_duration_minutes: number;
  break_duration_minutes: number;
  background_image_url?: string | null;
  created_at: string;
  participants: RoomParticipant[];
}

export interface RoomCreatePayload {
  name: string;
  description?: string | null;
  max_participants?: number;
  is_public?: boolean;
  study_duration_minutes?: number;
  break_duration_minutes?: number;
}

export interface RoomUpdatePayload {
  study_duration_minutes?: number;
  break_duration_minutes?: number;
  background_image_url?: string | null;
}

export async function createRoom(payload: RoomCreatePayload): Promise<RoomPublic> {
  return request<RoomPublic>("/api/v1/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateRoom(
  roomId: string,
  payload: RoomUpdatePayload
): Promise<RoomPublic> {
  return request<RoomPublic>(`/api/v1/rooms/${roomId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function listRooms(): Promise<RoomPublic[]> {
  const res = await request<{ items: RoomPublic[] }>("/api/v1/rooms");
  return res.items;
}

export async function joinRoom(roomCode: string): Promise<RoomPublic> {
  return request<RoomPublic>("/api/v1/rooms/join", {
    method: "POST",
    body: JSON.stringify({ room_code: roomCode }),
  });
}

export async function getRoom(roomId: string): Promise<RoomPublic> {
  return request<RoomPublic>(`/api/v1/rooms/${roomId}`);
}

export interface RoomPreviewPublic {
  id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  room_code: string;
  participant_count: number;
  max_participants: number;
  study_duration_minutes: number;
  break_duration_minutes: number;
  background_image_url?: string | null;
}

export async function discoverRooms(limit?: number): Promise<RoomPublic[]> {
  const qs = limit != null ? `?limit=${limit}` : "";
  const res = await request<{ items: RoomPublic[] }>(`/api/v1/rooms/discover${qs}`);
  return res.items;
}

export async function getRoomPreview(roomId: string): Promise<RoomPreviewPublic> {
  return request<RoomPreviewPublic>(`/api/v1/rooms/${roomId}/preview`);
}

export async function joinRoomById(roomId: string): Promise<RoomPublic> {
  return request<RoomPublic>(`/api/v1/rooms/${roomId}/join`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function uploadRoomBackground(roomId: string, file: File): Promise<RoomPublic> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await uploadWithAuthRetry(`/api/v1/rooms/${roomId}/background`, formData);
  const data = (await res.json().catch(() => ({}))) as RoomPublic | ApiError;
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Upload failed: ${res.status}`);
  }
  return data as RoomPublic;
}

export interface RoomChatMessage {
  id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
}

export async function getRoomChat(
  roomId: string,
  limit?: number,
  beforeId?: string
): Promise<RoomChatMessage[]> {
  const params = new URLSearchParams();
  if (limit != null) params.set("limit", String(limit));
  if (beforeId) params.set("before_id", beforeId);
  const qs = params.toString() ? `?${params}` : "";
  const res = await request<{ items: RoomChatMessage[] }>(
    `/api/v1/rooms/${roomId}/chat${qs}`
  );
  return res.items;
}

export async function sendRoomChatMessage(
  roomId: string,
  content: string
): Promise<RoomChatMessage> {
  return request<RoomChatMessage>(`/api/v1/rooms/${roomId}/chat`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });
}

export async function deleteRoom(roomId: string): Promise<void> {
  await request<{ status: string }>(`/api/v1/rooms/${roomId}`, {
    method: "DELETE",
  });
}

export interface NotePublic {
  id: string;
  user_id: string;
  title: string;
  content: string;
  content_type: string;
  tags: string[] | null;
  is_public: boolean;
  is_shared_to_forum?: boolean;
  forum_post_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NoteCreatePayload {
  title: string;
  content: string;
  content_type?: string;
  tags?: string[] | null;
  is_public?: boolean;
}

export async function listNotes(): Promise<NotePublic[]> {
  const res = await request<{ items: NotePublic[] }>("/api/v1/notes");
  return res.items;
}

export async function createNote(payload: NoteCreatePayload): Promise<NotePublic> {
  return request<NotePublic>("/api/v1/notes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteNote(noteId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/v1/notes/${noteId}`, {
    method: "DELETE",
  });
}

export interface TodoPublic {
  id: string;
  user_id: string;
  room_id: string | null;
  title: string;
  description: string | null;
  is_completed: boolean;
  priority: number;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface TodoCreatePayload {
  title: string;
  description?: string | null;
  room_id?: string | null;
  priority?: number;
}

export interface TodoUpdatePayload {
  title?: string;
  description?: string | null;
  priority?: number;
}

export async function listTodos(roomId?: string | null): Promise<TodoPublic[]> {
  const url = roomId
    ? `/api/v1/todos?room_id=${encodeURIComponent(roomId)}`
    : "/api/v1/todos";
  const res = await request<{ items: TodoPublic[] }>(url);
  return res.items;
}

export async function createTodo(payload: TodoCreatePayload): Promise<TodoPublic> {
  return request<TodoPublic>("/api/v1/todos", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function toggleTodo(todoId: string): Promise<TodoPublic> {
  return request<TodoPublic>(`/api/v1/todos/${todoId}/toggle`, {
    method: "PATCH",
    body: JSON.stringify({}),
  });
}

export async function updateTodo(todoId: string, payload: TodoUpdatePayload): Promise<TodoPublic> {
  return request<TodoPublic>(`/api/v1/todos/${todoId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteTodo(todoId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/v1/todos/${todoId}`, {
    method: "DELETE",
  });
}

export async function aiChat(payload: {
  prompt: string;
  note_id?: string | null;
  chat_session_id?: string | null;
  room_id?: string | null;
  auto_save_note?: boolean;
  action?: "chat" | "summarize" | "roadmap" | "create_todos";
}): Promise<{ chat_session_id: string; response: string; note_id?: string | null }> {
  if (NOTEBOOKLM_PROXY_MODE && (payload.action === undefined || payload.action === "chat")) {
    return request<{ chat_session_id: string; response: string; note_id?: string | null }>(
      "/api/v1/ai/chat",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  }
  return request<{ chat_session_id: string; response: string; note_id?: string | null }>(
    "/api/v1/ai/chat",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export interface RoomAICitation {
  source_id: string;
  title: string;
  chunk_index: number;
  page_number: number | null;
  quote: string;
}

export interface RoomAIChatResponse {
  thread_id: string;
  scope: "shared" | "personal";
  answer: string;
  citations: RoomAICitation[];
}

export interface RoomKnowledgeSource {
  id: string;
  room_id: string;
  owner_id: string;
  source_type: string;
  title: string;
  file_path: string | null;
  status: string;
  chunk_count: number;
  created_at: string;
}

export interface RoomAIArtifact {
  id: string;
  room_id: string;
  created_by: string;
  artifact_type: string;
  title: string;
  content_markdown: string | null;
  content_json: RoomArtifactContentJson | null;
  audio_file_path: string | null;
  created_at: string;
}

export interface RoomFlashcardItem {
  question: string;
  answer: string;
}

export interface RoomArtifactContentJson {
  flashcards?: RoomFlashcardItem[];
  [key: string]: unknown;
}

export async function uploadRoomAISource(roomId: string, file: File): Promise<RoomKnowledgeSource> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await uploadWithAuthRetry(`/api/v1/rooms/${roomId}/ai/sources/upload`, formData);
  const data = (await res.json().catch(() => ({}))) as RoomKnowledgeSource | ApiError;
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Upload failed: ${res.status}`);
  }
  return data as RoomKnowledgeSource;
}

export async function listRoomAISources(roomId: string): Promise<RoomKnowledgeSource[]> {
  const res = await request<{ items: RoomKnowledgeSource[] }>(`/api/v1/rooms/${roomId}/ai/sources`);
  return res.items;
}

export async function roomAIChat(payload: {
  room_id: string;
  question: string;
  scope: "shared" | "personal";
  thread_id?: string | null;
}): Promise<RoomAIChatResponse> {
  if (NOTEBOOKLM_PROXY_MODE) {
    return request<RoomAIChatResponse>(`/api/v1/rooms/${payload.room_id}/ai/chat`, {
      method: "POST",
      body: JSON.stringify({
        question: payload.question,
        scope: payload.scope,
        thread_id: payload.thread_id ?? null,
      }),
    });
  }
  return request<RoomAIChatResponse>(`/api/v1/rooms/${payload.room_id}/ai/chat`, {
    method: "POST",
    body: JSON.stringify({
      question: payload.question,
      scope: payload.scope,
      thread_id: payload.thread_id ?? null,
    }),
  });
}

export async function listRoomAIThreads(
  roomId: string,
  scope: "shared" | "personal"
): Promise<AIChatSession[]> {
  const res = await request<{ items: AIChatSession[] }>(
    `/api/v1/rooms/${roomId}/ai/threads?scope=${encodeURIComponent(scope)}`
  );
  return res.items;
}

export async function generateRoomAIArtifact(payload: {
  room_id: string;
  artifact_type: "study-guide" | "flashcards" | "quiz";
  question: string;
  scope?: "shared" | "personal";
  thread_id?: string | null;
}): Promise<RoomAIArtifact> {
  return request<RoomAIArtifact>(`/api/v1/rooms/${payload.room_id}/ai/artifacts/${payload.artifact_type}`, {
    method: "POST",
    body: JSON.stringify({
      question: payload.question,
      scope: payload.scope ?? "personal",
      thread_id: payload.thread_id ?? null,
    }),
  });
}

export async function generateRoomAudioOverview(payload: {
  room_id: string;
  question: string;
  scope?: "shared" | "personal";
  thread_id?: string | null;
}): Promise<RoomAIArtifact> {
  return request<RoomAIArtifact>(`/api/v1/rooms/${payload.room_id}/ai/audio-overview`, {
    method: "POST",
    body: JSON.stringify({
      question: payload.question,
      scope: payload.scope ?? "personal",
      thread_id: payload.thread_id ?? null,
    }),
  });
}

export async function listRoomAIArtifacts(
  roomId: string,
  artifactType?: string
): Promise<RoomAIArtifact[]> {
  const qs = artifactType ? `?artifact_type=${encodeURIComponent(artifactType)}` : "";
  const res = await request<{ items: RoomAIArtifact[] }>(`/api/v1/rooms/${roomId}/ai/artifacts${qs}`);
  return res.items;
}

export async function getRoomAIArtifact(roomId: string, artifactId: string): Promise<RoomAIArtifact> {
  return request<RoomAIArtifact>(`/api/v1/rooms/${roomId}/ai/artifacts/${artifactId}`);
}

export async function deleteRoomAIArtifact(roomId: string, artifactId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/v1/rooms/${roomId}/ai/artifacts/${artifactId}`, {
    method: "DELETE",
  });
}

// AI Chat Sessions & Messages

export interface AIChatSession {
  id: string;
  user_id: string;
  note_id: string | null;
  title: string | null;
  model_name: string;
  created_at: string;
  updated_at: string;
  last_message_at: string;
}

export interface AIChatCitation {
  source_id?: string;
  title?: string;
  chunk_index?: number;
  page_number?: number | null;
  quote?: string;
}

export interface AIChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  citations_json?: AIChatCitation[] | null;
  tokens_used: number | null;
  created_at: string;
}

export interface AIChatAttachment {
  id: string;
  session_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_at: string;
  is_indexed: boolean;
  text_chunk_count: number | null;
  index_error: string | null;
}

export async function listChatSessions(): Promise<{ items: AIChatSession[] }> {
  return request<{ items: AIChatSession[] }>("/api/v1/ai/sessions");
}

export async function listChatMessages(
  sessionId: string
): Promise<{ items: AIChatMessage[] }> {
  return request<{ items: AIChatMessage[] }>(
    `/api/v1/ai/sessions/${sessionId}/messages`
  );
}

export async function listChatAttachments(
  sessionId: string
): Promise<{ items: AIChatAttachment[] }> {
  return request<{ items: AIChatAttachment[] }>(
    `/api/v1/ai/sessions/${sessionId}/attachments`
  );
}

export async function deleteChatSession(sessionId: string): Promise<void> {
  await request(`/api/v1/ai/sessions/${sessionId}`, {
    method: "DELETE",
  });
}

export async function uploadChatAttachment(
  sessionId: string,
  file: File
): Promise<AIChatAttachment> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await uploadWithAuthRetry(`/api/v1/ai/sessions/${sessionId}/upload`, formData);
  const data = (await res.json().catch(() => ({}))) as AIChatAttachment | ApiError;
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Upload failed: ${res.status}`);
  }
  return data as AIChatAttachment;
}

// Forum

export interface ForumPostAttachment {
  id: string;
  post_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_at: string;
}

export interface ForumPostComment {
  id: string;
  post_id: string;
  parent_comment_id?: string | null;
  author_id: string;
  content: string;
  like_count: number;
  created_at: string;
  updated_at: string;
  author?: { id: string; username: string } | null;
  liked_by_user: boolean;
  attachments?: ForumPostCommentAttachment[];
}

export interface ForumPostPublic {
  id: string;
  note_id: string | null;
  author_id: string;
  title: string;
  content: string | null;
  excerpt: string | null;
  category: string;
  view_count: number;
  like_count: number;
  comment_count: number;
  created_at: string;
  updated_at: string;
  author?: { id: string; username: string } | null;
  liked_by_user: boolean;
  attachments: ForumPostAttachment[];
  comments: ForumPostComment[];
}

export interface ForumPostCreatePayload {
  note_id?: string | null;
  title: string;
  content?: string | null;
  excerpt?: string | null;
  category?: string;
}

export async function listForumPosts(
  limit?: number,
  offset?: number,
  category?: string | null
): Promise<{ items: ForumPostPublic[]; total: number }> {
  const params = new URLSearchParams();
  if (limit != null) params.set("limit", String(limit));
  if (offset != null) params.set("offset", String(offset));
  if (category) params.set("category", category);
  const qs = params.toString() ? `?${params}` : "";
  return request<{ items: ForumPostPublic[]; total: number }>(
    `/api/v1/forum${qs}`
  );
}

export async function getForumPost(postId: string): Promise<ForumPostPublic> {
  return request<ForumPostPublic>(`/api/v1/forum/${postId}`);
}

export async function createForumPost(
  payload: ForumPostCreatePayload
): Promise<ForumPostPublic> {
  return request<ForumPostPublic>("/api/v1/forum", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function toggleForumLike(
  postId: string
): Promise<{ liked: boolean }> {
  return request<{ liked: boolean }>(`/api/v1/forum/${postId}/like`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function deleteForumPost(postId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/v1/forum/${postId}`, {
    method: "DELETE",
  });
}

export async function uploadForumAttachment(
  postId: string,
  file: File
): Promise<ForumPostAttachment> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await uploadWithAuthRetry(`/api/v1/forum/${postId}/attachments`, formData);
  const data = (await res.json().catch(() => ({}))) as ForumPostAttachment | ApiError;
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Upload failed: ${res.status}`);
  }
  return data as ForumPostAttachment;
}

export async function listForumComments(
  postId: string,
  limit?: number,
  offset?: number
): Promise<{ items: ForumPostComment[]; total: number }> {
  const params = new URLSearchParams();
  if (limit != null) params.set("limit", String(limit));
  if (offset != null) params.set("offset", String(offset));
  const qs = params.toString() ? `?${params}` : "";
  return request<{ items: ForumPostComment[]; total: number }>(
    `/api/v1/forum/${postId}/comments${qs}`
  );
}

export async function createForumComment(
  postId: string,
  content: string,
  parentCommentId?: string | null
): Promise<ForumPostComment> {
  return request<ForumPostComment>(`/api/v1/forum/${postId}/comments`, {
    method: "POST",
    body: JSON.stringify({ content, parent_comment_id: parentCommentId ?? null }),
  });
}

export async function toggleForumCommentLike(
  commentId: string
): Promise<{ liked: boolean }> {
  return request<{ liked: boolean }>(`/api/v1/forum/comments/${commentId}/like`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function deleteForumComment(
  commentId: string
): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/v1/forum/comments/${commentId}`, {
    method: "DELETE",
  });
}

export interface ForumPostCommentAttachment {
  id: string;
  comment_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_at: string;
}

export async function uploadForumCommentAttachment(
  commentId: string,
  file: File
): Promise<ForumPostCommentAttachment> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await uploadWithAuthRetry(`/api/v1/forum/comments/${commentId}/attachments`, formData);
  const data = (await res.json().catch(() => ({}))) as
    | ForumPostCommentAttachment
    | ApiError;
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Upload failed: ${res.status}`);
  }
  return data as ForumPostCommentAttachment;
}

// Note attachments

export interface NoteAttachment {
  id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_at: string;
}

export async function uploadNoteAttachment(
  noteId: string,
  file: File
): Promise<NoteAttachment> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await uploadWithAuthRetry(`/api/v1/notes/${noteId}/attachments`, formData);
  const data = (await res.json().catch(() => ({}))) as NoteAttachment | ApiError;
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err?.error?.message ?? `Upload failed: ${res.status}`);
  }
  return data as NoteAttachment;
}
