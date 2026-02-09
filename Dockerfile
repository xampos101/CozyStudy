# CozyStudy Backend Dockerfile
FROM python:3.13-slim

WORKDIR /app

# Install system deps for PostgreSQL
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev \
    gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY pyproject.toml .
COPY cozystudy/ cozystudy/
COPY alembic.ini .
COPY migrations/ migrations/
COPY db/ db/

# Default: run migrations then uvicorn
ENV PYTHONUNBUFFERED=1
EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn cozystudy.app.main:app --host 0.0.0.0 --port 8000"]
