# CozyStudy Architecture

## Overview

CozyStudy is a full-stack collaborative study platform with real-time features, Pomodoro timers, shared notes, AI assistance, and Spotify integration.

## System Overview

```mermaid
flowchart TB
    subgraph Frontend [Frontend - Next.js 16]
        Pages["Pages: /, /login, /room, /rooms, /features"]
        Components[Components: auth, navbar, Pomodoro, panels]
        Lib[lib: api, api-demo, auth-demo]
        Pages --> Components
        Components --> Lib
    end

    subgraph Backend [Backend - FastAPI]
        REST[REST API v1]
        WS[WebSocket /api/v1/ws/rooms]
        REST --> AuthRouter[auth]
        REST --> UsersRouter[users]
        REST --> NotesRouter[notes]
        REST --> AIRouter[ai]
        REST --> SpotifyRouter[spotify]
    end

    subgraph Data [Data Layer]
        PG[(PostgreSQL)]
        Redis[(Redis optional)]
        Storage[File Storage]
    end

    subgraph External [External]
        Spotify[Spotify OAuth]
        LLM[OpenAI-compatible LLM]
    end

    Frontend -->|HTTP credentials include| Backend
    Frontend -->|WebSocket| WS
    REST --> PG
    REST --> Storage
    WS --> PG
    WS --> Redis
    SpotifyRouter --> Spotify
    AIRouter --> LLM
```

## Backend Clean Architecture

```mermaid
flowchart TB
    subgraph Presentation [Presentation Layer]
        REST[REST API v1]
        WS[WebSocket]
        Middleware[SecurityHeaders, CORS, CSRF]
    end

    subgraph Application [Application Layer]
        AuthUC[Auth Use Cases]
        NotesUC[Notes Use Cases]
        AIChatUC[AI Chat Use Case]
        SpotifyUC[Spotify Use Cases]
    end

    subgraph Domain [Domain Layer]
        Entities[Entities: User, StudyRoom, Note, etc]
        ValueObjects[Value Objects: Email, RoomCode]
    end

    subgraph Infrastructure [Infrastructure Layer]
        Repos[Repositories]
        JWT[JWT Handler]
        Encryption[Encryption Service]
        Storage[File Storage]
        SpotifyClient[Spotify OAuth + API]
        OpenAIClient[OpenAI Client]
    end

    REST --> AuthUC
    REST --> NotesUC
    REST --> AIChatUC
    REST --> SpotifyUC
    WS --> Repos
    AuthUC --> Repos
    NotesUC --> Repos
    AIChatUC --> Repos
    SpotifyUC --> Repos
    Repos --> Entities
    AuthUC --> JWT
    SpotifyUC --> SpotifyClient
    AIChatUC --> OpenAIClient
```

## API Endpoints Reference

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /healthz | No | Health check |
| POST | /api/v1/auth/register | No | Register user |
| POST | /api/v1/auth/login | No | Login |
| POST | /api/v1/auth/refresh | Cookie | Refresh tokens |
| POST | /api/v1/auth/logout | Cookie | Logout |
| GET | /api/v1/users/me | Yes | Current user |
| GET | /api/v1/notes | Yes | List notes |
| POST | /api/v1/notes | Yes | Create note |
| POST | /api/v1/notes/{id}/attachments | Yes | Upload attachment |
| POST | /api/v1/ai/chat | Yes | AI chat |
| GET | /api/v1/spotify/authorize | Yes | Start Spotify OAuth |
| GET | /api/v1/spotify/callback | Yes | Spotify OAuth callback |
| WS | /api/v1/ws/rooms/{room_id} | Cookie | WebSocket room |

## Database ER Diagram

```mermaid
erDiagram
    users ||--o{ study_rooms : "owner"
    users ||--o{ room_members : "member"
    users ||--o{ notes : "author"
    users ||--o{ refresh_tokens : "has"
    users ||--o| spotify_connections : "has"
    users ||--o{ pomodoro_sessions : "records"
    users ||--o{ ai_chat_sessions : "has"
    users ||--o{ todo_lists : "owns"
    users ||--o{ plan_lists : "owns"

    study_rooms ||--o{ room_members : "contains"
    study_rooms ||--o{ todo_lists : "room"
    study_rooms ||--o{ plan_lists : "room"
    study_rooms ||--o{ pomodoro_sessions : "room"

    notes ||--o{ note_attachments : "has"
    notes ||--o| forum_posts : "shared_as"
    notes ||--o{ ai_chat_sessions : "context"

    forum_posts ||--o{ forum_post_likes : "liked_by"
    users ||--o{ forum_posts : "author"

    plan_lists ||--o{ plan_items : "contains"

    ai_chat_sessions ||--o{ ai_chat_messages : "contains"

    users {
        uuid id PK
        string email
        string username
        string password_hash
        boolean is_active
    }

    study_rooms {
        uuid id PK
        uuid owner_id FK
        string room_code
        string current_session_type
        int session_duration_minutes
    }

    notes {
        uuid id PK
        uuid user_id FK
        string title
        text content
        string content_type
    }

    room_members {
        uuid room_id FK
        uuid user_id FK
        string role
        boolean is_online
    }

    refresh_tokens {
        uuid user_id FK
        string token_hash
        timestamptz expires_at
        timestamptz revoked_at
    }

    spotify_connections {
        uuid user_id FK
        text access_token
        text refresh_token
        timestamptz token_expires_at
    }

    ai_chat_sessions {
        uuid id PK
        uuid user_id FK
        uuid note_id FK
    }

    ai_chat_messages {
        uuid session_id FK
        string role
        text content
    }
```

## Middleware Pipeline

Request flow (order of execution):

```
Request
  → SecurityHeadersMiddleware  (X-Frame-Options, X-Content-Type-Options, etc.)
  → CORSMiddleware            (allow localhost:3000, credentials)
  → CSRFMiddleware            (for POST/PUT/PATCH/DELETE with cookie auth; exempt: /auth/*, /spotify/*)
  → Route Handler
```

CSRF exempt paths: `/healthz`, `/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/refresh`, `/api/v1/spotify/authorize`, `/api/v1/spotify/callback`.

## Backend Structure (`cozystudy/app/`)

| Layer | Path | Purpose |
|-------|------|---------|
| **Domain** | `domain/entities/`, `domain/value_objects/` | Business entities (User, StudyRoom, Note, Pomodoro, etc.) and value objects (Email, RoomCode) |
| **Application** | `application/use_cases/`, `application/services/` | Use cases: auth, notes, AI chat, Spotify; services: file_validator |
| **Infrastructure** | `infrastructure/database/`, `infrastructure/websocket/`, `infrastructure/security/`, `infrastructure/external/` | Repositories, models, WebSocket managers, JWT, encryption, storage, Spotify client, OpenAI client |
| **Presentation** | `presentation/api/v1/`, `presentation/api/websocket/`, `presentation/middleware/`, `presentation/schemas/` | REST endpoints, WebSocket, CSRF, auth middleware, Pydantic schemas |
| **Shared** | `shared/exceptions.py`, `shared/logging.py` | Cross-cutting concerns |

## Frontend Structure (`web/`)

| Path | Purpose |
|------|---------|
| `app/` | Next.js App Router |
| `app/page.tsx` | Home `/` |
| `app/(auth)/login/page.tsx` | Login `/login` |
| `app/room/page.tsx` | Study room `/room` |
| `app/rooms/page.tsx` | Rooms list `/rooms` |
| `app/features/page.tsx` | Features `/features` |
| `components/auth/` | login-form |
| `components/layout/` | navbar |
| `components/room/` | SoloStudyRoom, RoomHeader, PomodoroTimer, RoomSidebar, panels (notes, tasks, spotify, ai) |
| `components/ui/` | button, card, input, label, progress, scroll-area, sheet |
| `lib/api.ts` | REST API client (credentials: include) |
| `lib/api-demo.ts` | Mock API for demo mode |
| `lib/auth-demo.ts` | Demo session storage |
| `lib/demo-context.tsx` | Demo mode provider |
| `lib/mock-data.ts` | Mock data |
| `lib/theme.ts`, `lib/utils.ts` | Utilities |

## Tech Stack

- **Backend:** Python 3.13, FastAPI, SQLAlchemy (async), Alembic, Pydantic v2
- **Frontend:** Next.js 16, React 19, Tailwind CSS, TypeScript
- **Database:** PostgreSQL 15+
- **Cache/Pub-Sub:** Redis (optional, for WebSocket scaling)
- **Auth:** JWT (RS256) in HttpOnly cookies, CSRF protection
- **External:** Spotify OAuth, OpenAI-compatible LLM

## Security Model

- JWT-based auth with **HttpOnly cookies** (no `localStorage`)
- CSRF protection for state-changing requests (double-submit cookie)
- Input validation with Pydantic
- Spotify OAuth tokens encrypted at rest
- Upload allow-listing (type/size) + storage isolation
