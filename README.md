# SMB-Agent-OS

**Multi-tenant, Human-Supervised AI Operating System for Indian SMBs**

A production-grade, fully deterministic AI platform that automates inbound lead qualification and WhatsApp follow-ups while keeping the human owner in full control via an approval gate before any external message is sent.

---

## Key Features

- **Lead Qualification Agent** — Extracts intent, product, quantity, location, budget from multilingual messages
- **Multilingual Support** — English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati
- **Human Approval Gate** — NO external message is ever sent without Owner/Manager review and approval
- **Multi-Tenant Isolation** — Strict tenant-scoped data; cross-tenant queries blocked at the repository layer
- **Knowledge Hub (RAG)** — Owner-uploaded catalogues ground AI responses; prevents hallucinated prices
- **Partial Failure Recovery** — State machine resumes exactly where it failed
- **Evaluation Suite** — 10-case multilingual + adversarial benchmark with grounded metrics (10/10 passing)
- **Audit Trail** — Append-only event log with latency, cost, inputs/outputs for every agent action
- **Usage Metering** — Per-tenant token and cost tracking

---

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Start the API server (port 3001)

```bash
cd apps/api
npx tsx src/index.ts
```

### 3. Start the web frontend (port 3000)

```bash
cd apps/web
npm run dev
```

Open http://localhost:3000 — the app auto-bootstraps a demo tenant.

---

## Running Tests

```bash
# API tests (11 tests)
cd apps/api && npm test

# Shared package tests (2 tests)
cd packages/shared && npm test
```

All 13 tests pass in under 5 seconds using the in-memory database adapter.

---

## End-to-End Lead Workflow (9 Steps)

```
RECEIVED -> AUTHENTICATED -> CLASSIFIED -> CONTEXT_RETRIEVED ->
PLAN_CREATED -> VALIDATED -> AWAITING_APPROVAL -> EXECUTING -> COMPLETED
```

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/auth/signup | Create tenant + owner account |
| POST | /api/auth/login | Login, returns JWT |
| POST | /api/webhooks/whatsapp | WhatsApp Cloud API webhook |
| POST | /api/webhooks/form | Web form submission |
| GET | /api/approvals/pending | List pending approvals |
| POST | /api/approvals/:id/action | APPROVE / REJECT / ESCALATE |
| GET | /api/workflows/executions | List workflow executions |
| GET | /api/workflows/executions/:id/trace | Full step-by-step trace |
| POST | /api/knowledge/upload | Upload a knowledge document |
| GET | /api/knowledge/search?q=... | Semantic product search |
| POST | /api/evaluations/run | Run 10-case eval benchmark |
| GET | /api/dashboard/stats | KPI summary |
| GET | /api/audit | Audit event log |

---

## Security Model

- Cross-tenant isolation at the repository layer (Security Error on missing tenant_id)
- Approval gate: `send_approved_message` requires an APPROVED row in the DB
- RBAC via JWT + requireRole() middleware
- Adversarial injection detection in the AI extraction layer

---

## Phase 1 Evaluation Baseline (10/10)

| Metric | Value |
|--------|-------|
| Intent Extraction Accuracy | 100% |
| Adversarial Block Rate | 100% |
| Approval Gate Enforcement | 100% |
| Cross-Tenant Isolation | 0 leaks |
| Multilingual Coverage | EN, TE, HI, TA, KN |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| API | Express + TypeScript + tsx |
| Frontend | React 18 + Vite + Tailwind CSS |
| Shared Types | Zod + TypeScript |
| Database | PostgreSQL 16 + pgvector / in-memory |
| Auth | JWT + bcryptjs |
| Tests | Vitest |
| CI | GitHub Actions |
| Container | Docker Compose |

## Travel lead qualification (branch `feat/travel-lead-qualification`)

The app now runs as a travel agency demo by default (`BUSINESS_VERTICAL=travel`). Set `BUSINESS_VERTICAL=agro` for the original demo.

- **Claude is the brain** (`claude-opus-5-5` by default). It reads enquiries in any language and drafts replies, with structured JSON output validated by zod. It connects through the official Anthropic SDK when `ANTHROPIC_API_KEY` is set, or otherwise through Claude Code in headless mode (`claude -p`) using the local Claude login. If neither is available, or a call fails, a rule-based reader handles English enquiries and the UI says which one was used. See `apps/api/.env.example`.
- **Scores leads in code, not by the model:** hot, warm or cold out of 100, with every point explained (`apps/api/src/engine/travel_lead_scoring.ts`).
- **Drafts replies grounded in the package catalogue.** It never quotes a price that isn't in the Knowledge Hub, and it's honest when a budget is too low.
- **Keeps the approval gate.** Nothing is sent without a human approving it. Complaints, prompt-injection attempts and unreadable messages escalate to the owner.
- The demo business gets 7 **sample** packages (`apps/api/src/demo/travel_catalogue.ts`). Their prices are illustrative.

Tests: `cd apps/api && npx vitest run` (30 tests, 19 of them for the travel flow; Claude is replaced by a fake client in tests, so they make no live calls).
