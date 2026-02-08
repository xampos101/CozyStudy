# CozyStudy

![CozyStudy Logo](assets/CozyStudy_Letters.png)

[![CI](https://github.com/xampos101/CozyStudy/actions/workflows/ci.yml/badge.svg)](https://github.com/xampos101/CozyStudy/actions/workflows/ci.yml)

Collaborative study platform: Pomodoro timers, shared notes, AI assistance, and Spotify integration. Study together in real time.

## Features

- **Pomodoro timer** – Focus sessions with breaks, synced across the room
- **Shared notes** – Take and share notes; AI can help summarize
- **Tasks** – Track todos with pomodoro counts
- **Study rooms** – Create or join rooms, invite others via room code
- **AI assistant** – Get help with notes and study questions
- **Spotify** – Optional background music when connected

## Tech Stack

| Layer | Stack |
|-------|-------|
| Frontend | Next.js 16, React 19, Tailwind CSS, TypeScript |
| Backend | FastAPI, Python 3.13 |
| Database | PostgreSQL 15+ |
| Cache / Pub-Sub | Redis (optional) |
| Auth | JWT (RS256) in HttpOnly cookies, CSRF protection |

## Architecture

```mermaid
flowchart TB
    subgraph Frontend [Frontend]
        Next[Next.js 16]
    end
    subgraph Backend [Backend]
        API[FastAPI]
    end
    subgraph Data [Data Layer]
        PG[(PostgreSQL)]
        Redis[(Redis)]
    end
    Next --> API
    API --> PG
    API --> Redis
```

## Quick Start

### Backend

```bash
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install -r requirements.txt
cp .env.example .env     # Edit .env (DB, JWT paths)
# Generate JWT keys in secrets/ (see docs/SETUP.md)
alembic upgrade head
uvicorn cozystudy.app.main:app --reload
```

### Frontend

```bash
cd web
npm install
npm run dev
```

- API: http://localhost:8000  
- Frontend: http://localhost:3000  

## Documentation

- [Setup guide](docs/SETUP.md) – Full local setup for collaborators
- [Architecture](docs/ARCHITECTURE.md) – Backend/frontend structure, ER diagram, API reference
- [Flow diagrams](docs/FLOWS.md) – Auth, WebSocket, Spotify OAuth, notes, AI chat
- [Data flow](docs/DATA_FLOW.md) – Request/response schemas, WebSocket messages, cookies
- [Contributing](CONTRIBUTING.md) – How to contribute

## Security

- JWT-based auth with HttpOnly cookies
- CSRF protection for state-changing requests
- No secrets in Git: `secrets/`, `.env`, `*.pem` are ignored

## License

MIT – see [LICENSE](LICENSE).
