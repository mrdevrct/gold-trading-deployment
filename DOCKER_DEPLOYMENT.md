# Quick Deployment

## Prerequisites

- Linux server with Docker + Docker Compose plugin
- Open ports:
  - `3000` (frontend)
  - `8081` (backend, optional public access)

## Fastest Path

```bash
chmod +x deployment/run.sh deployment/stop.sh deployment/logs.sh
./deployment/run.sh
```

Notes:

- If `.env` does not exist, `run.sh` creates it from `docker.env.example` and continues deploy automatically.
- Current `docker.env.example` is prefilled to match the existing backend keys/config so extension handshake remains compatible.
- Backend container runs `npm run migrate` before startup, so DB schema updates (like order amount decimal support) are applied automatically.

## Optional overrides in `.env`

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_APP_VERSION`
- `BACKEND_URL`
- `NEXT_PUBLIC_API_PROXY_URL`
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_BACKEND_PORT`
- `NEXT_PUBLIC_WS_URL`
- `FRONTEND_URLS`
- `FRONTEND_PORT`
- `BACKEND_PORT`

## Operations

- Start/Update: `./run.sh`
- Logs (all): `./logs.sh`
- Logs (single service): `./logs.sh backend`
- Stop: `./stop.sh`

## Service names

- `gold-trading-frontend`
- `gold-trading-backend`
- `gold-trading-postgres`
- `gold-trading-redis`
