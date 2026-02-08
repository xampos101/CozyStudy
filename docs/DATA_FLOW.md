# CozyStudy Data Flow

Request/response formats, WebSocket message schemas, and cookie lifecycle.

## Auth Request/Response

### Register

**Request:** `POST /api/v1/auth/register`

```json
{
  "email": "user@example.com",
  "username": "username",
  "password": "min 12 chars",
  "full_name": "Optional"
}
```

**Response:** `AuthResponse` + `Set-Cookie` (access_token, refresh_token, csrf_token)

```json
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "username": "username",
    "full_name": null,
    "avatar_url": null,
    "is_active": true,
    "is_verified": false,
    "created_at": "2025-01-01T00:00:00Z"
  }
}
```

### Login

**Request:** `POST /api/v1/auth/login`

```json
{
  "email": "user@example.com",
  "password": "password"
}
```

**Response:** Same as Register.

### Refresh

**Request:** `POST /api/v1/auth/refresh` (no body; sends refresh_token cookie)

**Response:** Same as Login (new tokens in cookies and body).

---

## Cookie Lifecycle

| Cookie | HttpOnly | Purpose |
|--------|----------|---------|
| access_token | Yes | JWT (RS256); used for API auth and WebSocket |
| refresh_token | Yes | Opaque token; rotated on refresh |
| csrf_token | No | Read by JS; must be echoed in X-CSRF-Token header for state-changing requests |
| spotify_oauth_state | Yes | Short-lived; validates Spotify OAuth callback |

**Set on:** login, register, refresh  
**Cleared on:** logout

---

## Notes API

### List Notes

**Request:** `GET /api/v1/notes`

**Response:**

```json
{
  "items": [
    {
      "id": "uuid",
      "user_id": "uuid",
      "title": "Note title",
      "content": "Note content",
      "content_type": "markdown",
      "tags": ["tag1"],
      "is_public": false,
      "is_shared_to_forum": false,
      "forum_post_id": null,
      "created_at": "2025-01-01T00:00:00Z",
      "updated_at": "2025-01-01T00:00:00Z"
    }
  ]
}
```

### Create Note

**Request:** `POST /api/v1/notes`

```json
{
  "title": "Title",
  "content": "Content",
  "content_type": "markdown",
  "tags": ["tag1"],
  "is_public": false
}
```

### Upload Attachment

**Request:** `POST /api/v1/notes/{note_id}/attachments` (multipart/form-data, file field)

**Response:**

```json
{
  "id": "uuid",
  "file_name": "image.png",
  "file_path": "relative/path",
  "file_size": 1024,
  "mime_type": "image/png",
  "uploaded_at": "2025-01-01T00:00:00Z"
}
```

---

## AI Chat API

**Request:** `POST /api/v1/ai/chat`

```json
{
  "prompt": "User message",
  "note_id": "uuid or null",
  "chat_session_id": "uuid or null"
}
```

**Response:**

```json
{
  "chat_session_id": "uuid",
  "response": "Assistant reply"
}
```

---

## WebSocket Message Schemas

**Endpoint:** `WS /api/v1/ws/rooms/{room_id}`

### Incoming (client to server)

```json
{
  "type": "chat_message" | "pomodoro_start" | "presence_ping",
  "payload": {}
}
```

- Payload max size enforced (~10KB)
- Server adds `user_id` to payload before broadcast

### Outgoing (server to client)

```json
{
  "type": "chat_message" | "pomodoro_start" | "presence_ping" | "presence",
  "payload": {
    "user_id": "uuid",
    ...additional fields
  }
}
```

** presence (on join):** `{ "type": "presence", "payload": { "user_id": "...", "status": "joined" } }`
