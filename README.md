# Project 09 — AgentSphere

**Multi-Tenant AI Agent, Knowledge & Workflow Automation Platform**

AgentSphere is an enterprise AI SaaS control plane where organizations configure bounded AI agents, versioned system prompts, JSON-Schema-validated tools, tenant-isolated knowledge sources, model provider gateways, human-in-the-loop approval gates, usage quotas, and simulated billing.

---

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, Zod
- **Core Platform API (`backend/`)**: Node.js, Express, TypeScript, PostgreSQL (with `@electric-sql/pglite` zero-install local mode & `pg` Pool for PostgreSQL 16+), Redis (`ioredis` with graceful local in-memory fallback)
- **AI Pipeline & Provider Gateway (`ai-service/`)**: Python 3, FastAPI, Pydantic v2, HTTPX, pypdf

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for service boundaries, ER diagrams, and concurrency design.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (tested on Node v24.15.0)
- Python 3.11+ (tested on Python 3.14.7)
- Optional: Docker & Docker Compose for full PostgreSQL + Redis containerized stack

### 1. Environment Setup
```bash
cp .env.example .env
```

### 2. Start Python FastAPI AI Service (Port 8001)
```bash
cd ai-service
python -m venv .venv
# Windows: .\.venv\Scripts\activate  |  Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

### 3. Migrate, Seed & Start Core Express API (Port 4000)
```bash
cd backend
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

### 4. Start Next.js Frontend (Port 3000)
```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:3000** (UI) and **http://localhost:4000/api/docs** (Swagger/OpenAPI).

---

## Seeded Organization & Role Accounts

The seed script provisions **Apex Meridian Labs** with all 5 platform roles defined in the specification, plus an isolated second tenant (**Helios BioDynamics**) for cross-tenant security verification:

| Role | Email | Tenant |
| :--- | :--- | :--- |
| Organization Owner (`org_owner`) | `owner@agentsphere.local` | Apex Meridian Labs |
| AI Builder (`ai_builder`) | `builder@agentsphere.local` | Apex Meridian Labs |
| Workflow Operator (`workflow_operator`) | `operator@agentsphere.local` | Apex Meridian Labs |
| Auditor (`auditor`) | `auditor@agentsphere.local` | Apex Meridian Labs |
| Platform Administrator (`platform_admin`) | `admin@agentsphere.local` | Apex Meridian Labs |
| Isolated Tenant Owner (`org_owner`) | `helios-owner@agentsphere.local` | Helios BioDynamics |

Initial password is read from `SEED_USER_PASSWORD` in `.env` (default local dev: `AgentSphere@2026!`).

---

## Running Automated Tests & Evaluations

```bash
# Python FastAPI Pipeline & Gateway tests
cd ai-service && .\.venv\Scripts\python -m pytest -v

# Backend Typecheck, Unit, Integration & Security tests + Prompt Regression Evals
cd backend && npm run typecheck && npm test && npm run eval:prompts

# Frontend Unit tests & Production Build
cd frontend && npm test && npm run build
```

---

## Assessments 01–15 Coverage Matrix

| Assessment | Implementation Location | Verification |
| :--- | :--- | :--- |
| **01. AI SaaS Frontend** | `frontend/src/app/**` | Jest + RTL (`npm test`), `next build`, Playwright E2E |
| **02. AI Platform Backend** | `backend/src/routes/**` | Supertest integration suite (`backend/tests/integration/api.test.ts`) |
| **03. AI Data Architecture** | `backend/src/db/migrations/001_init.sql` | PostgreSQL DDL, transactions, idempotency index |
| **04. AI Platform Security** | `backend/src/services/crypto.ts`, `security.ts`, `middleware/rbac.ts` | AES-256-GCM vault, RBAC, prompt-injection & SSRF unit tests |
| **05. Python Document Pipeline** | `ai-service/app/pipeline/**` | `ai-service/tests/test_pipeline.py` + throughput benchmark |
| **06. FastAPI Model Gateway** | `ai-service/app/gateway/**` | `ai-service/tests/test_gateway.py` (streaming, fallback, outage) |
| **07. Agent Orchestration Engine** | `backend/src/services/orchestrator.ts` | Bounded steps, tool allowlist, approval pause/resume, idempotency |
| **08. AI Provider Integrations** | `ai-service/app/gateway/*_adapter.py`, `backend/src/services/retrieval.ts` | OpenAI, Anthropic, Gemini, Local Mock adapters + vector retrieval |
| **09. Docker AI Infrastructure** | `docker-compose.yml`, `*/Dockerfile` | Multi-service container definitions with healthchecks & memory limits |
| **10. Git & Prompt Governance** | `backend/src/routes/prompts.ts`, `frontend/src/app/dashboard/prompts` | Semver versions, peer review approval, activation & evals |
| **11. AI CI/CD & Evaluations** | `.github/workflows/ci.yml`, `evals/prompt_regression.json` | Automated tests, prompt regression script, container build, prod gate |
| **12. AI Safety & Reliability Testing** | `backend/tests/integration/api.test.ts`, `backend/tests/unit/security.test.ts` | Injection, tenant isolation, unauthorized tools, malformed output, loops |
| **13. AI API Documentation** | `docs/openapi.yaml`, `docs/AgentSphere.postman_collection.json`, `/api/docs` | Swagger UI + OpenAPI 3.1 + Postman collection |
| **14. AI SaaS Deployment** | `docs/DEPLOYMENT.md`, `backend/src/routes/health.ts` | HTTPS proxy config, `/health`, `/ready`, `/metrics`, backup/restore |
| **15. AI Incident Simulation** | `backend/src/routes/audit.ts`, `docs/INCIDENT_RCA.md` | Live incident drill endpoints + RCAs for all 5 failure modes |

---

## Known Limitations & Local Fallbacks
- When external LLM API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) are omitted, the FastAPI provider gateway deterministically routes requests to `local-mock` and marks `fallback_triggered` transparently in trace telemetry.
- When `DATABASE_URL` uses `pglite://` (default for zero-dependency local evaluation), PostgreSQL runs embedded via `@electric-sql/pglite`; Docker Compose switches automatically to `postgres:16-alpine` + `redis:7-alpine`.
