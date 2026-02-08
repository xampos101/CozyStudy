# CozyStudy Flow Diagrams

## Authentication Flow

### Register

```mermaid
sequenceDiagram
    participant User
    participant Web as Next.js
    participant API as FastAPI
    participant DB as PostgreSQL

    User->>Web: Submit register form
    Web->>API: POST /api/v1/auth/register
    API->>DB: register_user (store user, hash password)
    API->>API: login_user (verify credentials)
    API->>API: Sign JWT access + create refresh token
    API->>API: _set_auth_cookies
    Note over API: access_token, refresh_token, csrf_token
    API->>Web: AuthResponse + Set-Cookie
    Web->>User: Redirect to app
```

### Login

```mermaid
sequenceDiagram
    participant User
    participant Web as Next.js
    participant API as FastAPI
    participant DB as PostgreSQL

    User->>Web: Submit login form
    Web->>API: POST /api/v1/auth/login
    API->>DB: login_user (verify email/password)
    API->>DB: Store refresh_token hash
    API->>API: _set_auth_cookies
    API->>Web: AuthResponse + Set-Cookie
    Web->>User: Redirect to app
```

### Refresh Token

```mermaid
sequenceDiagram
    participant Web as Next.js
    participant API as FastAPI
    participant DB as PostgreSQL

    Web->>API: POST /api/v1/auth/refresh (with refresh_token cookie)
    API->>DB: rotate_refresh_token (verify hash, revoke old, create new)
    API->>API: Sign new access token
    API->>API: _set_auth_cookies (new tokens)
    API->>Web: AuthResponse + Set-Cookie
```

### Logout

```mermaid
sequenceDiagram
    participant Web as Next.js
    participant API as FastAPI
    participant DB as PostgreSQL

    Web->>API: POST /api/v1/auth/logout (with refresh_token cookie)
    API->>DB: Revoke refresh token
    API->>API: _clear_auth_cookies
    API->>Web: 200 OK
```

## CSRF Flow

```mermaid
sequenceDiagram
    participant Client
    participant API as FastAPI

    Note over API: On login/refresh: Set csrf_token cookie (readable by JS)
    Client->>API: POST/PUT/PATCH/DELETE (state-changing)
    API->>API: CSRFMiddleware
    alt Has access_token cookie and no Bearer header
        API->>API: Check X-CSRF-Token header == csrf_token cookie
        alt Mismatch or missing
            API->>Client: 403 Forbidden
        else Match
            API->>API: Continue to handler
        end
    else Exempt path or Bearer auth
        API->>API: Skip CSRF, continue
    end
```

Exempt paths: `/healthz`, `/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/refresh`, `/api/v1/spotify/authorize`, `/api/v1/spotify/callback`.

## WebSocket Room Flow

### Connect

```mermaid
sequenceDiagram
    participant Client
    participant WS as WebSocket Handler
    participant DB as PostgreSQL
    participant ConnMgr as ConnectionManager
    participant Redis as Redis

    Client->>WS: Connect to /api/v1/ws/rooms/{room_id}
    WS->>WS: Read access_token cookie
    WS->>WS: verify_access_token
    WS->>DB: RoomRepository.is_member(room_id, user_id)
    alt Not member
        WS->>Client: Close 1008
    else Member
        WS->>ConnMgr: connect(room_id, websocket, user_id)
        WS->>Redis: on_connect (ensure listener if Redis)
        WS->>ConnMgr: broadcast presence (user joined)
        WS->>Client: Connection established
    end
```

### Message Handling

Incoming message format:

```json
{
  "type": "chat_message" | "pomodoro_start" | "presence_ping",
  "payload": { ... }
}
```

Flow: Client sends JSON → WS validates → room_manager.broadcast to all in room (with user_id added to payload). If Redis configured, message is published to `room:{room_id}`; other API instances subscribe and broadcast to their local connections.

## Spotify OAuth Flow

```mermaid
sequenceDiagram
    participant User
    participant Web as Next.js
    participant API as FastAPI
    participant Spotify
    participant DB as PostgreSQL

    User->>Web: Click Connect Spotify
    Web->>API: GET /api/v1/spotify/authorize
    API->>API: Generate state, set spotify_oauth_state cookie
    API->>User: Redirect to Spotify authorize URL
    User->>Spotify: Authorize app
    Spotify->>API: Redirect to /api/v1/spotify/callback?code=&state=
    API->>API: Validate state cookie
    API->>Spotify: Exchange code for tokens
    Spotify->>API: access_token, refresh_token
    API->>API: Encrypt tokens
    API->>DB: Store in spotify_connections
    API->>User: Redirect back to app
```

## Note CRUD and Attachment Flow

### List Notes

```mermaid
sequenceDiagram
    participant Client
    participant API as FastAPI
    participant Repo as NoteRepository
    participant DB as PostgreSQL

    Client->>API: GET /api/v1/notes (with auth)
    API->>Repo: list_by_user(user_id, limit=50)
    Repo->>DB: Query notes
    DB->>Repo: Rows
    Repo->>API: Note models
    API->>Client: NotesListResponse
```

### Create Note

```mermaid
sequenceDiagram
    participant Client
    participant API as FastAPI
    participant Repo as NoteRepository
    participant DB as PostgreSQL

    Client->>API: POST /api/v1/notes {title, content, content_type, tags?, is_public?}
    API->>API: sanitize_html (if content_type=html)
    API->>Repo: create(user_id, title, content, ...)
    Repo->>DB: INSERT
    API->>Client: NotePublic
```

### Upload Attachment

```mermaid
sequenceDiagram
    participant Client
    participant API as FastAPI
    participant Validator
    participant Storage as LocalFileStorage
    participant Repo as NoteRepository
    participant DB as PostgreSQL

    Client->>API: POST /api/v1/notes/{id}/attachments (multipart file)
    API->>API: Verify note ownership
    API->>Validator: validate_upload(content, mime)
    API->>Storage: save_bytes (under upload_root_dir/note_id/)
    API->>Repo: add_attachment(note_id, file_name, path, size, mime)
    Repo->>DB: INSERT note_attachments
    API->>Client: NoteAttachmentPublic
```

## AI Chat Flow

```mermaid
sequenceDiagram
    participant Client
    participant API as FastAPI
    participant UseCase as chat_with_note
    participant Repo as Repositories
    participant OpenAI as OpenAI Client
    participant DB as PostgreSQL

    Client->>API: POST /api/v1/ai/chat {prompt, note_id?, chat_session_id?}
    API->>UseCase: chat_with_note(session, user_id, prompt, note_id, chat_session_id)
    UseCase->>Repo: Load note if note_id
    UseCase->>Repo: Load or create ai_chat_sessions, ai_chat_messages
    UseCase->>OpenAI: Chat completion (with note context if provided)
    OpenAI->>UseCase: Assistant response
    UseCase->>DB: Save user + assistant messages
    UseCase->>API: (chat_session_id, response)
    API->>Client: AIChatResponse
```

## End-to-End Data Flow

```mermaid
flowchart LR
    subgraph UserLayer [User Layer]
        UserAction[User Action]
    end

    subgraph Frontend [Frontend]
        Component[React Component]
        APIClient[api.ts / fetch]
    end

    subgraph Backend [Backend]
        Middleware[Middleware]
        Router[REST / WebSocket Router]
        UseCase[Use Case]
        Repo[Repository]
    end

    subgraph Data [Data]
        PG[(PostgreSQL)]
        Storage[File Storage]
    end

    UserAction --> Component
    Component --> APIClient
    APIClient -->|HTTP credentials include| Middleware
    Middleware --> Router
    Router --> UseCase
    UseCase --> Repo
    Repo --> PG
    Repo --> Storage
    Repo --> Component
```

## Git / Contribution Workflow

```mermaid
flowchart LR
    A[main] --> B[feature/xxx]
    B --> C[Commit]
    C --> D[Push]
    D --> E[Open PR]
    E --> F[Review]
    F --> G[Merge to main]
```

- Branch naming: `feature/xxx`, `fix/xxx`, `docs/xxx`
- Open PR against `main`
- Link PR to issue when applicable
- CI must pass before merge
