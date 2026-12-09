# Assessment 14 — Production Deployment, Security & Backup Guide

## 1. Environment & Secrets Management
1. Copy `.env.example` to `.env` on the deployment host (never commit `.env`).
2. Generate cryptographically strong secrets:
   - `JWT_ACCESS_SECRET` (32+ chars)
   - `JWT_REFRESH_SECRET` (32+ chars)
   - `ENCRYPTION_MASTER_KEY` (64 hex chars / 32 bytes for AES-256-GCM)
   - `AI_SERVICE_API_KEY` (internal service-to-service header token)
3. Keep PostgreSQL (`5432`) and Redis (`6379`) unexposed on the public network (bound to internal Docker network only).

## 2. Reverse Proxy & HTTPS (Caddy Example)
Place Caddy or Nginx in front of `frontend:3000` and `backend:4000` for automatic Let's Encrypt TLS:
```caddyfile
agentsphere.yourdomain.com {
  handle /api/* {
    reverse_proxy backend:4000
  }
  handle {
    reverse_proxy frontend:3000
  }
}
```

## 3. Containerized Startup
```bash
docker compose up -d --build
docker compose exec backend node dist/db/migrate.js
```

## 4. Backup & Restore Verification
```bash
# Logical PostgreSQL backup
docker compose exec -T postgres pg_dump -U agentsphere -Fc agentsphere > agentsphere_backup.dump

# Restore drill into verification database
docker compose exec -T postgres pg_restore -U agentsphere -d agentsphere_verify --clean --if-exists < agentsphere_backup.dump
```
