# CozyStudy Roadmap – Πλήρης και Λειτουργική Εφαρμογή

Οδηγός υλοποίησης για την ολοκλήρωση της CozyStudy.

## Τρέχουσα κατάσταση (μετά την υλοποίηση)

| Component | Backend | Frontend |
|-----------|---------|----------|
| Auth | register, login, refresh, logout | register, login, logout, getMe, CSRF |
| Users | GET /me | ✓ |
| Rooms | REST API + WebSocket | create, list, join, dynamic /room/[roomId] |
| Notes | list, create, attachments | ✓ API integration |
| AI Chat | POST /chat | ✓ API integration |
| Spotify | OAuth authorize/callback + return_to redirect | ✓ Connect button |
| Tasks | GET, POST, PATCH, DELETE | ✓ API integration |
| WebSocket | `/ws/rooms/{room_id}` | ✓ client, Pomodoro sync, Presence |
| CSRF | Middleware ενεργό | ✓ X-CSRF-Token header |

---

## Φάση 1: Auth & Σύνδεση με Backend ✓

- Σελίδα Register
- API client: register, refresh, getMe, logout, CSRF
- Auth state, redirects, demo mode toggle στο navbar

---

## Φάση 2: Rooms REST API & Frontend ✓

- Backend Rooms REST API (create, list, join, get)
- Frontend Rooms API, rooms page με modals, dynamic /room/[roomId]

---

## Φάση 3: Real-time WebSocket ✓

- WebSocket client (ws-client.ts, use-room-ws.ts)
- Συγχρονισμός Pomodoro
- Presence (online users)

---

## Φάση 4: Panels – Notes, AI, Tasks, Spotify ✓

- Notes Panel: GET/POST notes API
- Tasks Panel: Backend todos API + frontend
- AI Panel: POST /ai/chat
- Spotify Panel: OAuth flow με return_to redirect

---

## Φάση 5: Polish & Production Readiness

### Testing
- Περισσότερα unit tests για use cases και repositories
- E2E tests (Playwright) για critical flows

### Error handling & UX
- Friendly error messages για network failures
- Loading states (υλοποιημένα στα panels)
- 404 / unauthorized pages

### Docker & deployment
- `Dockerfile` για backend
- `docker-compose` με PostgreSQL + backend
- Οδηγίες στο [docs/SETUP.md](docs/SETUP.md)

### Security
- Environment variables για API URLs, secrets
- Rate limiting στα auth endpoints (αν χρειάζεται)
