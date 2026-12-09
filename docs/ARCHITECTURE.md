# AgentSphere Architecture & Data Design

## 1. Service Boundaries & Ownership

| Service | Runtime | Responsibility | Owns Data? |
| :--- | :--- | :--- | :--- |
| **Frontend (`frontend/`)** | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query | Responsive user interface, client validation (Zod), theme, SSE trace display | No (reads/writes via Core API) |
| **Core Platform API (`backend/`)** | Node.js, Express, TypeScript | Auth/JWT/RBAC, tenant isolation, orchestration state machine, approvals, billing, audit logs | **Yes — Authoritative System of Record (PostgreSQL)** |
| **AI Pipeline & Gateway (`ai-service/`)** | Python 3, FastAPI, Pydantic, HTTPX, pypdf | Document extraction, boundary-aware chunking, embeddings, multi-provider LLM routing & fallback | No (stateless processing service) |
| **Cache & Rate Limit (`redis`)** | Redis 7 (in-memory fallback in local dev) | Sliding-window rate limiting, transient cache | Ephemeral only |

## 2. System & Data-Flow Diagram

```mermaid
flowchart LR
  U[Browser / API Client] -->|HTTPS + JWT / x-api-key| FE[Next.js Frontend :3000]
  FE -->|REST + SSE /api/v1| API[Express Core API :4000]
  API -->|SQL Transactions & Tenant Guard| PG[(PostgreSQL 16)]
  API -->|Rate Limit & Cache| RD[(Redis 7)]
  API -->|Internal Auth Header| AI[FastAPI AI Service :8001]
  AI -->|HTTPS + Timeout/Retry| LLM[OpenAI / Anthropic / Gemini / Local Mock]
```

## 3. Database Entity-Relationship Diagram

```mermaid
erDiagram
  TENANTS ||--o{ TENANT_MEMBERSHIPS : has
  USERS ||--o{ TENANT_MEMBERSHIPS : joins
  TENANTS ||--o{ API_KEYS : issues
  TENANTS ||--o{ PROVIDER_CONFIGS : configures
  TENANTS ||--o{ TOOLS : registers
  TENANTS ||--o{ AGENTS : owns
  AGENTS ||--o{ PROMPT_VERSIONS : versions
  AGENTS }o--o{ TOOLS : allowlists
  TENANTS ||--o{ DOCUMENTS : stores
  DOCUMENTS ||--o{ DOCUMENT_CHUNKS : splits
  AGENTS ||--o{ EXECUTIONS : runs
  EXECUTIONS ||--o{ EXECUTION_STEPS : traces
  EXECUTIONS ||--o{ APPROVAL_REQUESTS : pauses_for
  TENANTS ||--o{ USAGE_RECORDS : meters
  TENANTS ||--|| SUBSCRIPTIONS : subscribes
  TENANTS ||--o{ INVOICES : bills
  TENANTS ||--o{ AUDIT_LOGS : records
```

## 4. Concurrency, Idempotency & Trade-Offs

- **Execution Idempotency:** `executions` defines a partial unique index `UNIQUE(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL`. Retried client requests return the original execution and steps safely (`deduplicated: true`) without double-charging tokens or double-invoking tools.
- **Transactional Boundaries:** Tenant registration, prompt activation (`is_active` toggle), document chunk replacement (re-indexing), and subscription plan upgrades run inside PostgreSQL `BEGIN ... COMMIT` transactions so partial writes cannot occur.
- **Local vs Production Database:** Production and Docker Compose use PostgreSQL 16 (`pg` Pool). For zero-install local evaluation on machines without Docker or native Postgres installed, `backend/src/db/client.ts` supports `pglite://` using the genuine PostgreSQL SQL engine (`@electric-sql/pglite`) running the exact same SQL migrations.
- **Deterministic Model Fallback:** External LLM providers (OpenAI, Anthropic, Gemini) are invoked via HTTPX when tenant or environment API keys are provided. When external keys are omitted or an upstream 5xx outage occurs, the FastAPI gateway safely falls back to `local-mock` (clearly labeled in execution traces and `fallback_triggered: true`).
