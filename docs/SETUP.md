# CozyStudy – Local Setup Guide

Step-by-step setup for collaborators.

## Prerequisites

- Python 3.13+
- Node.js 20+
- PostgreSQL 15+ (or Docker)
- Redis (optional, for WebSocket scaling)

## 1. Clone the Repository

```bash
git clone https://github.com/xampos101/CozyStudy.git
cd CozyStudy
```

## 2. Backend Setup

### Virtual Environment

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate
```

### Install Dependencies

```bash
pip install -r requirements.txt
```

### Database

Create a PostgreSQL database:

```sql
CREATE DATABASE cozystudy;
```

Or with Docker:

```bash
docker run -d --name cozystudy-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=cozystudy -p 5432:5432 postgres:16
```

Run migrations:

```bash
alembic upgrade head
```

### Environment Variables

Copy the example env file:

```bash
cp .env.example .env
```

Edit `.env` and set at minimum:

- `DATABASE_URL` – PostgreSQL connection string
- `JWT_PRIVATE_KEY_PEM_PATH` – path to your JWT private key
- `JWT_PUBLIC_KEY_PEM_PATH` – path to your JWT public key

### JWT Keys (secrets/)

**Never commit the `secrets/` folder or any `.pem` files.**

Generate RSA keys for JWT:

```bash
mkdir -p secrets
openssl genrsa -out secrets/jwt_private.pem 2048
openssl rsa -in secrets/jwt_private.pem -pubout -out secrets/jwt_public.pem
```

Ensure `secrets/` is in `.gitignore` (it is by default).

### Run Backend

```bash
uvicorn cozystudy.app.main:app --reload
```

API: http://localhost:8000

## 3. Frontend Setup

```bash
cd web
npm install
npm run dev
```

Frontend: http://localhost:3000

## 4. Optional: Redis

For WebSocket pub/sub and scaling:

```bash
docker run -d --name cozystudy-redis -p 6379:6379 redis:7
```

Set `REDIS_URL=redis://localhost:6379/0` in `.env`.

## 5. Quick Check

- Backend: http://localhost:8000/docs (Swagger UI)
- Frontend: http://localhost:3000
- Login with demo mode or register a user

## 6. Docker Deployment

Run backend + PostgreSQL with Docker Compose:

```bash
# Create .env with DATABASE_URL overridden for Docker (optional - compose sets it)
# Ensure JWT_PRIVATE_KEY_PEM_PATH=/app/secrets/jwt_private.pem and JWT_PUBLIC_KEY_PEM_PATH=/app/secrets/jwt_public.pem in .env
# Or set these in .env for Docker:
# JWT_PRIVATE_KEY_PEM_PATH=secrets/jwt_private.pem
# JWT_PUBLIC_KEY_PEM_PATH=secrets/jwt_public.pem

# Generate JWT keys in secrets/
mkdir -p secrets
openssl genrsa -out secrets/jwt_private.pem 2048
openssl rsa -in secrets/jwt_private.pem -pubout -out secrets/jwt_public.pem

# Run
docker compose up -d

# Backend: http://localhost:8000
# Run frontend separately: cd web && npm run dev
```

## Troubleshooting

- **JWT errors:** Verify `secrets/jwt_private.pem` and `secrets/jwt_public.pem` exist and paths in `.env` are correct.
- **Database connection:** Check `DATABASE_URL` and that PostgreSQL is running.
- **CORS:** Backend allows `http://localhost:3000` and `http://127.0.0.1:3000` by default.
