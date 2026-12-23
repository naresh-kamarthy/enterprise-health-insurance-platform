# Enterprise Health Insurance Management Platform

**Runtime:**
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-5.x-000000?logo=express&logoColor=white)](https://expressjs.com/)

**Frontend:**
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](apps/web)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](apps/web)

**Data & Messaging:**
[![MongoDB](https://img.shields.io/badge/MongoDB-7.x-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-7.x-FF4438?logo=redis&logoColor=white)](https://redis.io/)
[![Kafka](https://img.shields.io/badge/Apache%20Kafka-3.9-231F20?logo=apachekafka&logoColor=white)](https://kafka.apache.org/)

**Platform & DevOps:**
[![Docker](https://img.shields.io/badge/docker-compose-2496ED?logo=docker&logoColor=white)](docker-compose.yml)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-Helm-326CE5?logo=kubernetes&logoColor=white)](deploy/helm/ehim)
[![Terraform](https://img.shields.io/badge/Terraform-AWS-7B42BC?logo=terraform&logoColor=white)](infra/terraform)

**AI & Quality:**
[![Gemini AI](https://img.shields.io/badge/Google%20Gemini-AI%20integration-886FBF?logo=googlegemini&logoColor=white)](#tech-stack)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

> A secure, production-targeted microservices reference implementation for member and provider health-insurance workflows (India jurisdiction baseline). The `api-gateway` acts as a thin edge reverse proxy and API documentation host, while business rules and domain data remain strictly with their owning services.

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Screenshots](#screenshots)
- [Quick Start](#quick-start)
- [Tech Stack](#tech-stack)
- [Repository Layout](#repository-layout)
- [Architecture](#architecture)
- [Security & Compliance](#security--compliance)
- [API Documentation](#api-documentation)
- [Testing & Quality Gates](#testing--quality-gates)
- [Infrastructure & Deployment](#infrastructure--deployment)
- [CI/CD Pipeline](#cicd-pipeline)
- [Contributing & Git Workflow](#contributing--git-workflow)
- [Troubleshooting](#troubleshooting)
- [License](#license)

## Overview

The platform covers the full health-insurance lifecycle across 11 domain services and a React frontend:

| Lifecycle stage | Owning service | Port |
|---|---|---|
| Identity, authN/authZ, MFA, sessions | `identity-service` | 3002 |
| Member profiles, dependents, KYC metadata | `member-service` | 3003 |
| Provider organizations & network directory | `provider-service` | 3004 |
| Plan catalogue, versioned rules, eligibility | `product-service` | 3005 |
| Premium rating & underwriting referrals | `quote-service` | 3006 |
| Policy binding, renewals, cancellations | `coverage-service` | 3007 |
| Authorizations, claims, adjudication | `claims-service` | 3008 |
| Premium collection & refunds | `payments-service` | 3009 |
| Commissions & regulatory reporting | `finance-service` | 3010 |
| Agent directory, licensing, hierarchy | `agent-service` | 3011 |
| Edge proxy & API docs | `api-gateway` | 3001 |
| Member & operations UI | `apps/web` (Vite) | 5173 |

## Key Features

- **Full policy lifecycle** — quote → underwriting referral → coverage binding → renewals, grace periods, cancellations, reinstatements
- **Claims operations** — prior authorizations, intake, deterministic advisory signals, human adjudication queues, investigations, and evidence document management
- **Security-first design** — TOTP MFA, rotating refresh tokens, account approval gating, field-level AES-256-GCM PII encryption, signed payment webhooks
- **Event-driven integration** — versioned Kafka domain events with transactional outbox relay and a member-facing deduplicated event inbox
- **Deterministic money handling** — all premiums and claim amounts computed in integer paise, server-side only
- **AI-assisted claims triage** — optional Gemini-powered risk signals and workflow triage with deterministic fallbacks (advisory only, never auto-decides)
- **Production-ready platform** — OpenTelemetry tracing, Prometheus metrics, structured logging, Helm charts, Terraform IaC, and a fully automated CI/CD pipeline

## Screenshots

<!-- TODO: capture the web UI (login, dashboard, claims queue) and add to docs/assets/ -->

| Dashboard | Claims Review | Provider Network |
|---|---|---|
| _member dashboard_ | _adjudication queue_ | _provider directory_ |

## Quick Start

### Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| Node.js | `>= 22.18` | See `.nvmrc` |
| npm | `>= 10` | `packageManager` pinned in `package.json` — run `corepack enable` to auto-use the pinned version |
| Docker | 24+ | Only needed for local infra (`docker compose`) and image builds |
| MongoDB | 7.x replica set | Required for transactions (Atlas or local replica set) |
| Redis | 7.x | Optional — rate limiting & product catalogue cache |
| Kafka | 3.9 (KRaft) | Optional — domain events |

### 1. Clone & install

```bash
git clone <repository-url>
cd enterprise-insurance-platform
npm install
```

### 2. Configure environment

```bash
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
```

**Required variables:**

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB connection string with replica-set support |
| `JWT_ACCESS_SECRET` | Random secret, minimum 32 characters — shared by all token-verifying services |
| `FIELD_ENCRYPTION_KEY` | 64-character hex string for AES-256-GCM PII encryption — generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

**Common optional variables** (full reference: [`.env.example`](.env.example) — the source of truth):

| Variable | Enables |
|---|---|
| `REDIS_URL` | Distributed rate limiting (identity) + product catalogue cache |
| `KAFKA_BROKERS` | Async domain events via transactional outbox relay |
| `PAYMENT_PROVIDER=razorpay` + `RAZORPAY_*` | Real payment collection (default: `mock`) |
| `GEMINI_API_KEY` | AI claims risk signals, triage & document verification |
| `DOCUMENT_STORAGE_DRIVER=s3` + `S3_*` | Cloud document storage (default: `local`) |
| `SMTP_URL` | Real password-reset / verification emails (logs links in dev otherwise) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OpenTelemetry trace export |
| `SECRETS_FILE` / `SECRETS_MANAGER_ARN` | External secret injection before env parsing |

> [!IMPORTANT]
> Never commit `.env` or production credentials. Do not set `PORT` in `.env` — each service declares its own default port in `src/config/env.ts`.

### 3. Run the platform

Start infrastructure dependencies (Kafka, Redis, Prometheus, Grafana, Loki, Promtail):

```powershell
docker compose up -d kafka redis prometheus grafana loki promtail
```

Then run everything — web app plus all 11 backend services in one terminal:

```powershell
npm run dev
```

Or run pieces individually:

```powershell
npm run dev:web        # Vite dev server on :5173 (proxies /api to :3001)
npm run dev:gateway    # API gateway edge proxy on :3001
npm run dev:identity   # Identity & auth on :3002
npm run dev:member     # Member service on :3003
npm run dev:provider   # Provider service on :3004
npm run dev:product    # Product catalogue on :3005
npm run dev:quote      # Quote & rating on :3006
npm run dev:coverage   # Coverage & policy lifecycle on :3007
npm run dev:claims     # Claims on :3008
npm run dev:payments   # Payments on :3009
npm run dev:finance    # Finance on :3010
npm run dev:agent      # Agent management on :3011
```

> `npm run dev` creates demo accounts (`*@demo.local` / `DevPassword123!`) and refuses to run when `NODE_ENV=production`.

## Tech Stack

- **Language / runtime:** TypeScript 5.x on Node.js `>= 22.18`
- **API:** Express.js, Zod-validated contracts (`@ehim/contracts`)
- **Frontend:** React 19 + TypeScript, Vite
- **Data:** MongoDB 7 (transactions, replica set), Redis 7 (cache/rate limit), Kafka 3.9 KRaft (domain events)
- **Security:** JWT access tokens, rotating refresh tokens (httpOnly cookies), TOTP MFA, AES-256-GCM field-level PII encryption (`@ehim/security`), HMAC deterministic lookup tokens
- **Observability:** Prometheus metrics, OpenTelemetry tracing, Pino structured logs, Grafana/Loki/Promtail
- **Payments:** Provider-agnostic port — `mock` and Razorpay adapters, signed webhooks, server-side amount calculation
- **AI:** Google Gemini API (`gemini-2.5-flash`) — advisory claims risk signals, triage, adjudication assist, and document content verification in `claims-service` (deterministic fallbacks when `GEMINI_API_KEY` is unset)
- **Docs:** OpenAPI 3.1 served by the gateway

## Repository Layout

```text
apps/
  web/                     React 19 + TypeScript member & operations UI (Vite)
services/
  api-gateway/             Edge only: reverse proxy + OpenAPI docs (:3001)
  identity-service/        AuthN/AuthZ: login, MFA (TOTP), sessions, password reset, admin, audit (:3002)
  member-service/          Member profiles, dependents, and domain event inbox (:3003)
  provider-service/        Provider organization directory & network management (:3004)
  product-service/         Health-plan catalogue, versioned rules, and eligibility checks (:3005)
  quote-service/           Eligibility checks, deterministic premium rating, and underwriting referrals (:3006)
  coverage-service/        Quote-to-coverage binding, consent capture, renewals, cancellations, reinstatements (:3007)
  claims-service/          Prior authorizations, claims intake, adjudication, investigations, documents (:3008)
  payments-service/        Premium collection: provider port (mock / Razorpay), webhooks, refunds (:3009)
  finance-service/         Commission rules/ledger + operational & regulatory reporting (:3010)
  agent-service/           Agent profiles, licensing, hierarchy, and member assignment (:3011)
packages/
  contracts/               @ehim/contracts — shared, runtime-validated API contracts (Zod)
  eventing/                @ehim/eventing — versioned event envelopes, transactional outbox relay, Kafka pub/sub
  observability/           @ehim/observability — Prometheus metrics, RED metrics, OpenTelemetry tracing
  security/                @ehim/security — AES-256-GCM field-level PII encryption & secret bootstrap
infrastructure:
  docker-compose.yml       Local dev stack: Kafka (KRaft), Redis, Prometheus, Grafana, Loki, Promtail
  docker/service.Dockerfile Multi-stage container build template for all services & web
deployment & monitoring:
  infra/terraform/         Terraform IaC for AWS (VPC, EKS, RDS/DocumentDB, ElastiCache)
  deploy/helm/ehim/        Helm chart for Kubernetes deployment across environments
  monitoring/              Prometheus scrape config, Grafana dashboards/provisioning, Loki & Promtail configs
  .github/workflows/ci.yml CI pipeline: typecheck, lint, test, build, npm audit, Trivy scans
docs/
  PROJECT_WORKFLOW.md      Phased and week-wise delivery plan
  eventing.md              Event topics, guarantees, and replay runbook
  deployment.md            Container, Kubernetes, and Terraform deployment guide
  api/openapi.yaml         OpenAPI 3.1 definition for the gateway surface
```

### Feature-first module layout

Every domain service uses a modular monolith-in-microservice layout — controller, service, and repository responsibilities live together inside their business module:

```text
services/<domain>-service/
  src/
    server.ts                 Process entry point
    app.ts                    Express application setup
    config/env.ts             Zod-validated environment configuration
    platform/
      auth.ts                 JWT verification, requireAuth & requireRole guards
      fieldCipher.ts          PII field-level encryption helpers (@ehim/security)
      http.ts                 Standardized error handlers & response helpers
      logger.ts               Pino structured logger
    infrastructure/
      mongo.ts                MongoDB connection manager
      redis.ts                Redis connection manager & graceful fallback
    modules/
      <context>/              Bounded context / domain feature
        <context>.routes.ts         HTTP adapter only (validate input & map status)
        <context>.service.ts        Business rules & use cases
        <context>.repository.ts     Persistence port interface
        <context>.mongoRepository.ts MongoDB adapter implementing port
        <context>.container.ts      Dependency injection & repository selection
        <context>.types.ts          Domain entities & DTOs
        infrastructure/             Mongoose schemas & models
        *.test.ts                   Co-located test suites
    test/setup.ts             Test database lifecycle & JWT token helpers
```

The `api-gateway` is intentionally minimal — it holds no business state:

```text
services/api-gateway/src/
  config/env.ts
  platform/http.ts
  platform/openapi.ts
  platform/proxy.ts
  app.ts
  server.ts
```

## Architecture

```text
                 ┌──────────────┐
                 │  apps/web    │  React 19 SPA (:5173)
                 └──────┬───────┘
                        │ /api/*
                 ┌──────▼───────┐
                 │ api-gateway  │  Edge proxy + OpenAPI docs (:3001)
                 └──────┬───────┘
        ┌───────────────┼───────────────────────────────────┐
        │               │                                   │
 ┌──────▼──────┐ ┌──────▼───────┐  ... (11 domain services)   │
 │  identity   │ │   member     │  :3002 – :3011              │
 └──────┬──────┘ └──────┬───────┘                             │
        │               │                                     │
        └───────┬───────┘                                     │
                │  sync HTTP (JWT-verified)                   │
                │  async domain events (Kafka, versioned)     │
        ┌───────▼────────┐   ┌──────────┐   ┌───────────────┐ │
        │    MongoDB     │   │  Redis   │   │    Kafka      │ │
        │  (replica set) │   │ (cache / │   │  (KRaft)      │ │
        └────────────────┘   │  ratelimit)│  └───────────────┘ │
                             └──────────┘                      │
        ┌────────────────────────────────────────────────────┘
        │  Prometheus metrics · OpenTelemetry traces · Pino logs
        └──▶ Grafana / Loki / Promtail (monitoring/)
```

Cross-service boundaries are strictly enforced:

- Domain services verify the same JWT issued by `identity-service` using a shared `JWT_ACCESS_SECRET` (`iss: ehim-identity`, `aud: ehim-services`) — no service-to-service token exchange.
- Services never import internal domain code from another service. Inter-service communication occurs strictly via HTTP client calls or asynchronous versioned Kafka domain events.
- Shared API request/response schemas and type definitions reside exclusively in `packages/contracts`.

## Security & Compliance

- **Authentication & sessions:** `identity-service` is the sole issuer of JWT access tokens and refresh tokens. Handles registration, login, TOTP MFA enrollment/challenges, session revocation, password reset, and immutable security audit logging.
- **Account approval gating:** Self-registered `POLICYHOLDER` accounts begin in `PENDING` status (encoded in the JWT `accountStatus` claim). Users verify their email via a 6-digit code (`POST /api/v1/auth/email/verify`) and are approved by a `PLATFORM_ADMIN` (`POST /api/v1/admin/users/:id/approve|reject`). Until `ACTIVE`, domain services reject requests with `ACCOUNT_NOT_APPROVED`. Member profiles mirror this lifecycle (`PENDING → ACTIVE`).
- **Field-level PII encryption:** Sensitive PII is encrypted at rest in MongoDB using AES-256-GCM via `@ehim/security` (`ehim-enc-v1:` prefix). Indexed lookups on encrypted fields use deterministic HMAC lookup tokens (e.g., `emailLookup`). Services wire `platform/fieldCipher.ts` / `platform/fieldEncryption.ts` using `FIELD_ENCRYPTION_KEY` — a 64-hex secret that must never be reused from `JWT_ACCESS_SECRET`.
- **Payments safety:** All amounts are calculated server-side from stored policy premiums; provider webhooks are signature-verified.
- **Claims evidence:** Document uploads support `local` and `s3` storage adapters with magic-byte validation and a scanner pipeline.
- **Secret management:** `@ehim/security` supports external secret injection (`SECRETS_FILE`, AWS Secrets Manager) before env parsing; environment variables always take precedence.
- **Reporting vulnerabilities:** Please do **not** open public issues for security vulnerabilities — contact the repository maintainers privately.

## API Documentation

- OpenAPI 3.1 spec: [`docs/api/openapi.yaml`](docs/api/openapi.yaml)
- Interactive docs are served by the gateway once running (`npm run dev:gateway`) — see `GET /` or the docs route in `services/api-gateway/src/platform/openapi.ts`.
- Health check: `GET /health` on every service.

## Testing & Quality Gates

Run the full verification suite before submitting changes:

```powershell
npm test               # Unit & integration tests across all workspaces
npm run typecheck      # TypeScript type checking across all workspaces
npm run lint           # oxlint static analysis across all workspaces
npm run build          # Compile shared packages and build all services & web app
npm run test:coverage  # Tests with V8 coverage reporting
```

Integration tests require a MongoDB replica set (transactions) — CI spins up a single-node `mongo:7.0` replica set automatically (see `.github/workflows/ci.yml`).

## Infrastructure & Deployment

- **Containerization:** Multi-stage `docker/service.Dockerfile` (backend services, parameterized via `SERVICE` build-arg) and `apps/web/Dockerfile` (React frontend served via Nginx).
- **Local Docker Compose:** `docker compose up -d kafka redis prometheus grafana loki promtail` for dependencies; the full stack (gateway, web, all services) is also defined in `docker-compose.yml`.
- **Kubernetes (Helm):** `deploy/helm/ehim/` — deploy to any cluster with `helm install`.
- **AWS Terraform:** `infra/terraform/` — VPC, EKS, ElastiCache Redis, DocumentDB/MongoDB.
- **Monitoring:** Prometheus scrape config, Grafana dashboards/provisioning, Loki & Promtail configs under `monitoring/`.
- **Guides:** [`docs/deployment.md`](docs/deployment.md) (containers, Kubernetes, Terraform), [`docs/eventing.md`](docs/eventing.md) (topics, guarantees, replay runbook), [`docs/PROJECT_WORKFLOW.md`](docs/PROJECT_WORKFLOW.md) (delivery plan).

## CI/CD Pipeline

`.github/workflows/ci.yml` runs on every push to `main` and every pull request:

| Job | What it does |
|---|---|
| `verify` | `npm ci` → build packages → typecheck → lint → integration tests against a MongoDB replica set → build all workspaces |
| `dependency-scan` | `npm audit --audit-level=critical` + Trivy filesystem scan (CRITICAL/HIGH) |
| `images` | Matrix build of all 11 service images + Trivy image scan per service |
| `web-image` | Build & scan the web image |

## Contributing & Git Workflow

We follow industry-standard practices — please adhere to them in pull requests:

### Branching

- `main` is protected and always deployable. Never commit directly to `main`.
- Branch naming: `feat/<scope>-<short-desc>`, `fix/<scope>-<short-desc>`, `chore/<desc>`, `docs/<desc>` (e.g., `feat/claims-prior-auth`).

### Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <subject>

<body — explain why, not what>
```

Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `ci`. Scope is typically the service or package name (e.g., `feat(claims-service): add prior-auth expiry sweep`).

### Pull requests

1. Keep PRs small and focused; one logical change per PR.
2. Ensure `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` pass locally.
3. Never commit secrets, `.env` files, or credentials — CI secret scanning and Trivy will flag them.
4. Update `docs/api/openapi.yaml` and shared `packages/contracts` schemas when changing API surfaces.
5. New domain behavior requires tests co-located with the module (`*.test.ts`).

Questions or issues? Open a GitHub issue — for security vulnerabilities, contact the maintainers privately instead (see [Security & Compliance](#security--compliance)).

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `npm run dev` fails on package build | Shared packages must build first — the script handles it; if manual, run `npm run build:packages` |
| Tests fail with transaction errors | `MONGODB_URI` must point to a **replica set** (Atlas or `rs.initiate` locally) |
| `ACCOUNT_NOT_APPROVED` on API calls | Approve the seeded/demo user via `POST /api/v1/admin/users/:id/approve` as `PLATFORM_ADMIN` |
| Kafka consumers not receiving events | Start infra: `docker compose up -d kafka`; verify `KAFKA_BROKERS` in `.env` |
| PII decryption errors | `FIELD_ENCRYPTION_KEY` changed or mismatched — encrypted data is unrecoverable without the original key |
| Port already in use | Each service has a fixed default port; stop conflicting processes or override via service `env.ts` config |
