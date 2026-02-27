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

For `/api/v1/audio/podcast` (edge-tts + MP3 merging), ensure `ffmpeg` is installed and available on PATH.
If ffmpeg is not available in PATH, set `FFMPEG_PATH` in `.env` to your ffmpeg `bin` folder or `ffmpeg.exe` path.

Room AI Audio overview and Podcast TTS use edge-tts multilingual voices (`en-US-AndrewMultilingualNeural` / `en-US-AvaMultilingualNeural`) on the backend.

No external TTS API key is required for this flow.

### NotebookLM engine (optional, AI proxy mode)

CozyStudy can run AI Chat and Room AI through a LlamaNotebookLM MCP server (backend-proxy mode).

**To use Groq only (no NotebookLM):** leave `NOTEBOOKLM_ENABLED=false` in `.env` (default). You will see "NotebookLM engine is unavailable" only if `NOTEBOOKLM_ENABLED=true` but the MCP server is not running—in that case set `NOTEBOOKLM_ENABLED=false` to use Groq only.

**To use NotebookLM:**

1) Start the MCP server first (e.g. from `LlamaNotebookLM/notebookllama-main`: `uv run src/notebookllama/server.py`; ensure it listens on the port used in `NOTEBOOKLM_MCP_URL`, e.g. 8001).
2) Then start CozyStudy backend on `:8000`.

Environment variables in CozyStudy `.env`:

- `NOTEBOOKLM_ENABLED=true`
- `NOTEBOOKLM_MCP_URL=http://127.0.0.1:8001/mcp`
- `NOTEBOOKLM_REQUEST_TIMEOUT_SECONDS=120`

Frontend optional flag (`web/.env.local`):

- `NEXT_PUBLIC_NOTEBOOKLM_PROXY=true`

When this mode is enabled:

- AI Chat queries are proxied to NotebookLM `query_index_tool`
- Room AI chat queries are proxied to NotebookLM `query_index_tool`
- Room/Chat source uploads are also sent to NotebookLM `process_file_tool` in background
- If NotebookLM MCP is down, AI endpoints return 503 with a message; set `NOTEBOOKLM_ENABLED=false` to fall back to Groq only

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
- [Encryption guide](docs/encryption.md) – Key setup and encrypted field rollout
- [GDPR guide](docs/gdpr.md) – Export/delete/consent workflows
- [Security policy](SECURITY.md) – Reporting and hardening checklist
- [Contributing](CONTRIBUTING.md) – How to contribute

## Security

- JWT-based auth with HttpOnly cookies
- CSRF protection for state-changing requests
- No secrets in Git: `secrets/`, `.env`, `*.pem` are ignored

## License

MIT – see [LICENSE](LICENSE).