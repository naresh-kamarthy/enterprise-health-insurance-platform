# Enterprise Health Insurance Management Platform — Project Workflow

This workflow is the delivery baseline for the reference implementation. It
defines the order of work and the gates required before progressing. This
document reflects the current implementation status across all completed
phases (Phases 0 through 5, and core infrastructure for Phase 6).

## 1. Delivery principles

- Start with business boundaries, threat modelling, data classification, and
  measurable acceptance criteria before implementation.
- Deliver vertical slices through the UI, API, persistence, events, and tests.
- Keep policy, claims, finance, and identity responsibilities separated by
  bounded context. Begin with independently testable services and extract
  deployable microservices only where ownership and operational boundaries are
  clear.
- Treat authorization, auditability, idempotency, privacy, and failure recovery
  as acceptance criteria, not follow-up hardening.
- Use synthetic data only. Do not commit credentials, real customer data, or
  payment-card data.
- Make AI outputs advisory and explainable. Never let a model approve, deny, or
  settle a claim without an authorized human decision.

### Technology stack baseline

Select the latest supported stable releases when implementation begins, then
pin exact versions in lockfiles and container images. Avoid floating dependency
versions in deployed environments; record compatibility and upgrade decisions.

| Area | Baseline |
| --- | --- |
| Web application | React 19 with TypeScript and Vite 8; React Router 8; Material UI (MUI) for accessible enterprise components and Tailwind CSS 4 for layout/utilities under one documented theme. |
| Client data and forms | TanStack Query 5 for server state; React Hook Form with Zod validation; Zustand 5 for small, genuinely client-owned state; Recharts 3 for operational charts; Socket.IO client 4 for authorized live updates. |
| Frontend testing | Vitest 5 and React Testing Library 16 for unit/component tests, plus browser-level end-to-end coverage for critical member/provider journeys. |
| API services | Node.js >= 22.18 LTS, Express.js 5, and TypeScript 7; REST APIs documented with OpenAPI 3.1; Zod request validation; Mongoose 9 for MongoDB; Pino structured logging; Socket.IO server for authorized real-time communication. |
| Persistence and cache | MongoDB Atlas / replica set for development/testing; MongoDB transactions where needed. Redis 7 for caching, distributed rate limits, and ephemeral session-related data. |
| Events and files | Apache Kafka 3.9 with transactional outbox, versioned/schema-validated events, idempotent consumers, bounded retries, dead-letter handling, and documented replay. S3-compatible private object storage for documents with upload validation and scanning/quarantine. |
| AI | Google Gemini 2.5 Flash advisory risk signals and fraud/inconsistency assessments with human-in-the-loop review gates. |
| Security and delivery | Short-lived access tokens, refresh-token rotation, TOTP MFA, RBAC/resource authorization, TLS, AES-256-GCM field-level PII encryption, audit logging, secret management, and dependency/container scanning. Docker Compose for local development; Kubernetes and Helm for orchestration; Terraform for AWS infrastructure; GitHub Actions for CI/CD. |
| Observability | OpenTelemetry instrumentation, Prometheus metrics, Grafana dashboards, and centralized structured log aggregation (Loki/Promtail) with sensitive-data redaction. |

## 2. Current implementation status

The platform has completed vertical slices across all core business domains:

- **Phase 0 — Scope and domain discovery:** Completed. Target jurisdiction (India baseline), user roles, health plan structures, claims workflows, and synthetic data boundaries defined.
- **Phase 1 — Architecture and engineering foundation:** Completed. Strict bounded contexts defined across 11 microservices (`api-gateway`, `identity`, `member`, `provider`, `product`, `quote`, `coverage`, `claims`, `payments`, `finance`, `agent`) and 4 shared packages (`contracts`, `eventing`, `observability`, `security`).
- **Phase 2 — Secure platform and delivery foundation:** Completed. React 19 + Vite frontend, Express/TypeScript microservices, OpenAPI 3.1 gateway, JWT auth with refresh rotation and TOTP MFA, RBAC/resource authorization, MongoDB Atlas persistence, Redis caching/rate limiting, Kafka eventing, S3-compatible document storage, and GitHub Actions CI/CD pipeline.
- **Phase 3 — Customer, product, rating, and policy slice:** Completed. Member profiles and dependents, provider directory, health plan catalogue with versioned benefit/eligibility/premium rules, deterministic premium quotes in integer paise, underwriting referral queue, quote-to-coverage binding with consent capture, idempotent enrollment, renewal scheduling (30/7/1 day notices), cancellations, and reinstatements.
- **Phase 4 — Claims and document workflow:** Completed. Prior authorization requests, medical claims intake with durable references and status history, deterministic advisory signals (high-value, missing prior auth, duplicate window), human adjudication review queues with separation of duties and approval limits, claims investigations with findings/recommendations/outcomes, and secure document storage with content validation, magic-byte checks, scanner pipeline, and CLEAN-only downloads.
- **Phase 5 — Premium collection, commissions, and reporting:** Completed. Payments service with provider port (`mock` and `razorpay` adapters), server-side amount derivation, signed webhook verification, refund handling, versioned commission rules (`DRAFT → ACTIVE → RETIRED`), traceable commission ledger accrual, and access-controlled operational/regulatory reports with CSV export auditing.
- **Phase 6 — Resilience, security, and operational readiness (Partial):** Implemented Prometheus metrics (`/metrics`), OpenTelemetry tracing, Grafana dashboards, Loki/Promtail log aggregation, Docker Compose local stack, Terraform AWS infrastructure, Helm Kubernetes charts, and CI security scanning (Trivy, npm audit). Ongoing: disaster recovery drills, penetration testing, and formal SLO sign-off.
- **Phase 7 — Release and continuous improvement:** Pending. Awaiting production compliance review, legal/actuarial validation, and operational readiness sign-off.

## 3. Project delivery sequence

### Phase 0 — Scope and domain discovery

**Work**

- Confirm target jurisdiction(s), initial insurance lines, user roles, and
  regulatory/reporting obligations.
- Map member/dependent, provider staff, agent, underwriter, claims analyst,
  finance, compliance, and administrator journeys.
- Define policy eligibility, rating inputs, renewal rules, claims evidence,
  approval limits, commission rules, and retention boundaries.
- Classify personal, health, financial, and document data; establish privacy,
  retention, and access requirements.

**Initial application role names (draft)**

| Role name | Primary access and responsibility |
| --- | --- |
| Member / Policyholder | View and manage own enrollment, covered dependents, coverage, authorizations, claims, and documents. |
| Provider Staff | Access only their provider organization's permitted member eligibility, prior-authorization, claim, and document workflows. |
| Agent / Broker | Manage assigned customers, quotes, applications, policies, renewals, and applicable commission information. |
| Underwriter | Review assigned applications and make authorized underwriting decisions; no unrestricted claims access. |
| Claims Analyst | Review assigned authorization requests, claims, investigations, and risk/document signals; record evidence and rationale, decide within configured authority limits, and recommend or record permitted investigation outcomes without bypassing approval controls. |
| Finance Operations | Review commission and reporting records within assigned scope; no unnecessary clinical-document access. |
| Compliance / Regulatory Reporting Officer | Access approved audit and reporting data for compliance duties; exports and sensitive access are logged. |
| Platform Administrator | Manage technical configuration and accounts; business-data access is not granted by default and any exceptional access is audited. |

Covered-dependent and guardian access must be scoped through verified member
relationships and applicable age/consent rules, not treated as unrestricted
member access. Enforce roles together with resource attributes such as member,
provider organization, assignment, decision limit, and data sensitivity.

**Exit gate**

**Status:** ✅ Completed

### Phase 1 — Architecture and engineering foundation

**Work**

- Define context boundaries, API ownership, event contracts, service
  communication, consistency requirements, and failure modes.
- Document architecture decisions, trust boundaries, threat model, data flows,
  and recovery objectives.
- Establish repository conventions, TypeScript standards, local development
  dependencies, configuration/secrets handling, and CI quality gates.
- Specify API versioning, OpenAPI conventions, event versioning, audit events,
  correlation IDs, and error formats.

**Exit gate**

- Architecture and threat-model reviews complete; service contracts and
  acceptance tests are agreed before dependent slices begin.

**Status:** ✅ Completed

### Phase 2 — Secure platform and delivery foundation

**Work**

- Build the React/TypeScript application shell and shared API client.
- Establish Express/TypeScript service templates, validation, structured
  logging, platform liveness/readiness probes, and centralized error handling.
- Add identity integration seams for short-lived access tokens, refresh-token
  rotation, MFA, RBAC, and resource-level authorization.
- Provision development/test infrastructure for the selected MongoDB replica
  set, Redis, event broker, and S3-compatible document storage.
- Add CI for formatting, linting, type checks, unit tests, dependency checks,
  secret scanning, container scanning, and artifact creation.

**Exit gate**

- A protected, observable health-checked vertical slice runs locally and in CI.
- Authentication and authorization behavior is covered by negative as well as
  positive tests; secrets are injected, not stored in source.

**Status:** ✅ Completed

### Phase 3 — Customer, product, rating, and policy slice

**Work**

- Implement customer and agent profiles with scoped access and audit history.
- Publish versioned insurance products and configurable eligibility/rating
  inputs.
- Calculate and explain premium quotes using deterministic, versioned rules.
- Create policies with validated state transitions, effective dates, and
  transaction/outbox handling where persistence and event publication must
  remain consistent.
- Add renewal previews, notices, acceptance, and lapse/renewal outcomes.

**Exit gate**

- End-to-end tests cover quote-to-bind and renewal paths, invalid transitions,
  duplicate submissions, authorization boundaries, and audit records.
- Financial calculations use decimal-safe representations and have reviewed
  examples and rounding rules.

**Status:** ✅ Completed

### Phase 4 — Claims and document workflow

**Work**

- Register claims against eligible policies; return a durable claim reference
  and current status.
- Upload documents using scoped, short-lived storage authorization; validate
  file type/size, scan/quarantine uploads, and keep object access private.
- Implement triage, investigation tasks, evidence review, human approval,
  rejection, appeal/reopen where in scope, and claim status history.
- Publish versioned claim events through an outbox; make consumers idempotent
  and route exhausted failures to a dead-letter path with replay procedures.
- Provide real-time status updates only to authenticated, authorized
  subscribers; retain REST polling/read APIs as the recovery path.

**Exit gate**

- Claim lifecycle integration tests cover concurrency, duplicate events,
  retry/replay, unauthorized document/status access, and auditable decisions.
- AI fraud/document signals are recorded with provenance and confidence, and
  route cases for human review rather than making an adverse decision.

**Status:** ✅ Completed

### Phase 5 — Premium collection, commissions, and reporting

**Work**

- Collect premium dues raised by coverage activation and renewal through
  idempotent payment intents with durable references, provider checkout
  abstraction (mock provider for development, real PSP integration seam),
  webhook/callback verification, and explicit state transitions
  (`PENDING → SUCCEEDED | FAILED | CANCELLED`, `SUCCEEDED → REFUNDED`).
- Reconcile provider state against recorded payments; never mark a payment
  successful from a client claim alone. Support bounded retries, duplicate
  webhook handling, cancellation, and refunds with audit history.
- Publish versioned payment state events so downstream finance workflows
  react only to verified transitions.
- Calculate agent commissions from versioned policy/rate rules and emit
  traceable ledger/reporting inputs; define payout/settlement and
  cancellation clawback rules before production use.
- Build access-controlled operational and regulatory reporting with
  reproducible filters, time boundaries, and export audit records.

**Exit gate**

- Premium collection, refund, and reconciliation tests cover duplicate
  submissions, out-of-order/duplicate webhooks, provider outages, and
  unauthorized payment access.
- Commission and report totals reconcile to source records and have documented
  ownership and jurisdiction-specific review.

**Status:** ✅ Completed

### Phase 6 — Resilience, security, and operational readiness

**Work**

- Add service-level metrics, traces, structured logs, dashboards, and actionable
  alerts; redact sensitive fields and propagate correlation/trace context.
- Exercise database transaction boundaries, broker outages, Redis loss,
  storage failures, rate limits, and downstream timeouts.
- Validate backup/restore, retention/deletion, key rotation, incident response,
  event replay, and disaster-recovery procedures.
- Run threat-model review, dependency/container scanning, API authorization
  tests, and an OWASP ASVS/API Security Top 10 control review.

**Exit gate**

- No unresolved critical/high security findings; exceptions have an owner,
  expiry, and mitigation.
- SLOs, recovery objectives, runbooks, alerts, and restore/replay evidence are
  reviewed before a production-like deployment.

**Status:** 🔄 Partially Complete — Observability, metrics, tracing, and CI/CD scanning implemented. Disaster recovery drills and formal security review pending.

### Phase 7 — Release and continuous improvement

**Work**

- Deploy through reviewed infrastructure-as-code and environment promotion;
  separate development, staging, and production credentials and data.
- Use backward-compatible API/event/database changes, rollout health checks,
  feature flags for risky behavior, and a tested rollback strategy.
- Validate accessibility, usability, load behavior, privacy notices, and
  support/operations handoff.
- Track operational, claims, customer experience, fraud-review, and reliability
  measures without exposing sensitive data.

**Exit gate**

- Release owner signs off on acceptance, security, operational readiness,
  migration/rollback, monitoring, and support ownership.

**Status:** ⏳ Pending

## 4. Week-wise implementation plan (7 weeks)

The schedule below maps the phases to calendar weeks; it complements rather
than replaces phase exit gates. It assumes a cross-functional delivery team of
roughly engineers with product/domain, QA, platform, and security support,
two-week planning cycles, and timely decisions from business stakeholders.
This is a planning baseline, not a delivery commitment. Re-estimate after scope,
jurisdiction, team capacity, and external dependencies are confirmed. Security,
testing, documentation, and operational work continue throughout all weeks.

For this health-insurance baseline, the scope includes member enrollment and
coverage, provider directory, eligibility and benefits, prior authorization,
medical claims adjudication, premium collection, and commission/reporting
workflows. "Real-time" means
authorized near-real-time status delivery; the business must define measurable
latency and availability objectives in Week 1. APIs remain the authoritative
source of current state, and jurisdiction-specific health-data requirements
must be confirmed before production use.

| Implementation week | Phase | Planned outcomes and review checkpoint | Status |
| --- | --- | --- | --- |
| Week 1 | 0–1 — Discovery and architecture | Confirm target members, provider organizations/staff, payer roles, initial health plan, jurisdiction questions, MVP boundaries, and measurable real-time latency/availability objectives. Approve member/provider/payer workflows, coverage and claim state machines, acceptance criteria, bounded contexts, health-data flows, threat model, and architecture decisions. Record unresolved regulatory/business assumptions. | ✅ Completed |
| Week 2 | 1–2 — Foundation | Set up the Vite/React/TypeScript frontend and Node.js/Express/TypeScript API skeletons, repository conventions, configuration boundaries, pinned dependencies, and GitHub Actions CI for lint/type checks and tests. Add OpenAPI 3.1, Zod validation, Mongoose, Pino, health/readiness, and Vitest/Testing Library harnesses. Use Docker Compose for local MongoDB replica-set, Redis, Kafka, and S3-compatible storage dependencies. | ✅ Completed |
| Week 3 | 2–3 — Identity and member/provider foundation | Implement identity integration seams, short-lived access and refresh-token flows, MFA design/integration, RBAC, resource authorization, and audit events. Verify negative authorization tests. Build member enrollment/profile and provider directory/organization slices, product catalogue/versioning, and role-scoped access. Establish React Router navigation, MUI components, and Tailwind theme conventions. | ✅ Completed |
| Week 4 | 3 — Eligibility, rating, and coverage | Implement configurable coverage eligibility and benefit rules, plus deterministic versioned premium calculation; use React Hook Form/Zod and TanStack Query in quote flows. Review limits, exclusions, accumulators where applicable, decimal precision, and quote expiry. Complete quote-to-enrollment/bind, member coverage activation, consent/disclosure capture, idempotency, persistence/outbox behavior, and member/provider eligibility-query tests. Implement renewal preview and re-rating, scheduled in-app notices at 30/7/1 days, explicit member acceptance, contiguous renewal/lapse transitions, and regression tests across policy state changes. | ✅ Completed |
| Week 5 | 4 — Claims and documents | Deliver prior-authorization requests and medical claim registration against member coverage; include claim references/status history, authorization checks, and duplicate-submission protection. Add secure document upload for health/claim evidence, scoped storage access, file validation, quarantine/scanning integration seam, data minimization, and access/audit tests. Implement authorization/claim review queues, evidence review, coverage/benefit checks, examiner actions, decision rationale, approval limits, and separation-of-duties controls. Add Kafka topics for versioned coverage, eligibility, authorization, and claim events; transactional outbox, schema validation, idempotent consumers, bounded retries, dead-letter handling, and replay runbook. Deliver authenticated Socket.IO server/client updates for coverage/eligibility, prior-authorization, and claim status to authorized members, provider staff, and payer staff; retain REST recovery/read APIs. Add deterministic workflow automation and human review for AI signals. | ✅ Completed |
| Week 6 | 5 — Payments, commissions, and reporting | Implement premium payment intents against active coverage and renewal dues, provider checkout abstraction with mock/real PSP seam, webhook verification, payment state machine and history, and idempotent `payments.payment.state_changed` events. Add commission rules/versioning and traceable ledger accruals from verified platform events. Add refunds/cancellation handling, payment-to-coverage reconciliation, access-controlled operational/regulatory reporting for coverage, claims, payments, and commissions; validate jurisdiction-specific reporting scope with domain owners. | ✅ Completed |
| Week 7 | 6–7 — Operations and release readiness | Add OpenTelemetry traces, Prometheus metrics, Grafana dashboards, centralized logs, alerts, sensitive health-data redaction, real-time delivery latency/availability monitoring, rate-limit/failure behavior, and service runbooks. Validate backup/restore, key/secrets handling, retention, event replay, and real-time reconnect/load behavior. Deploy with Terraform to AWS using Kubernetes/Helm; verify container and infrastructure configuration. Run Vitest/Testing Library and member/provider/payer end-to-end and authorization suites, dependency/container scanning, threat-model review, accessibility checks, recovery exercises, and resolve or formally accept findings. Rehearse migration and rollback, verify SLOs/alerts/support ownership, complete acceptance sign-offs, and make a go/no-go decision for a controlled reference release. | 🔄 In Progress |

### Weekly planning and control

- At the start of each week, confirm the intended outcome, accountable owner,
  dependencies, and acceptance tests; keep work sliced into reviewable changes.
- Review a working end-to-end increment at least every two weeks. Do not mark a
  phase complete solely because its calendar weeks elapsed; its exit gate must
  pass.
- If an upstream decision, vendor integration, or security finding blocks work,
  record the blocker and re-sequence dependent tasks rather than silently
  dropping the gate.
- Reforecast the remaining weeks at each two-week review. Adjust the timeline
  for confirmed product scope, team capacity, compliance obligations, and
  environment/vendor lead times.

## 5. Core health insurance business workflow

### Member coverage lifecycle

1. Authenticate the member or authorized agent and verify access to the member
   profile and covered dependents.
2. Select a published health plan version and collect only the minimum required
   enrollment and quote inputs.
3. Evaluate enrollment eligibility and plan benefits; calculate a versioned
   premium quote with clear limits, exclusions, and quote expiry.
4. Record consent and required disclosures, then activate coverage with an
   idempotent command and auditable state transition.
5. Support member/provider eligibility checks and renewal servicing; re-evaluate
   applicable rules and capture acceptance before renewal takes effect.

### Prior-authorization lifecycle

1. An authorized provider submits a service request for a covered member with
   only the information required by the applicable review process.
2. Validate member coverage, provider access, request completeness, and
   duplicate submissions; return a durable reference and current status.
3. Route the request using deterministic plan rules and review queues; record
   evidence, reviewer actions, rationale, and any authorized decision.
4. Publish status changes to authorized member/provider subscribers without
   exposing unnecessary health information in notifications.

### Claim lifecycle

1. Authenticate the member or authorized provider and verify coverage and
   relevant service dates without disclosing unrelated member data.
2. Register the medical claim idempotently; return a durable reference, next
   steps, and current status.
3. Collect claim evidence securely; scan and verify uploads before authorized
   reviewer access.
4. Apply deterministic plan/benefit rules and optional explainable
   fraud/document signals; route exceptions for human investigation.
5. Record evidence, examiner actions, adjudication rationale, approvals, and
   required separation of duties.
6. Record the adjudication outcome and notify authorized subscribers through
   verified status transitions.

### Premium collection lifecycle

1. Raise a premium due when coverage activates or a renewal is confirmed;
   expose the amount in INR paise and the coverage reference to the member.
2. Create an idempotent payment intent linked to the coverage; return a
   durable reference and provider checkout details without exposing
   cardholder data to the platform.
3. Verify provider callbacks/webhooks server-side and reconcile provider
   state before recording `SUCCEEDED`; treat client-side success signals as
   unverified until confirmed.
4. Record `FAILED`/`CANCELLED` outcomes with reasons, allow bounded retry,
   and permit `REFUNDED` only from `SUCCEEDED` with authorization and audit.
5. Publish payment state events so coverage status, commission accrual, and
   reporting reflect only verified transitions.

### Real-time delivery and privacy

- Publish authorized status changes for member coverage/eligibility,
  prior-authorization, and medical claims through versioned events.
- Authenticate Socket.IO connections and authorize every subscription against
  the member, provider organization, or payer role; re-check access when
  subscriptions or relevant relationships change.
- Send minimal status payloads. Do not put diagnoses, clinical notes, documents,
  or unnecessary personal health information in push messages, logs, or
  telemetry.
- Treat the API as the source of truth. On reconnect, missed sequence, or
  delivery failure, clients must refresh state through an authorized API query.
- Measure delivery latency and availability against objectives agreed during
  discovery; do not imply instantaneous delivery or clinical decisioning.

### Event and failure workflow

1. Persist domain state and an outbox event atomically when they must not diverge.
2. Publish events with schema version, event ID, aggregate ID, timestamp, and
   correlation/causation metadata; exclude unnecessary personal data.
3. Deduplicate consumer effects by event ID and make retries bounded.
4. Send exhausted messages to a dead-letter queue with alerting and documented,
   access-controlled replay.
5. Reconcile external effects such as document scanning from provider/storage
   state rather than assuming delivery succeeded.

## 6. Cross-cutting definition of done

A workflow slice is complete only when:

- Business rules and state transitions are documented and validated at API
  boundaries.
- Authorization is checked server-side for both action and resource scope.
- Sensitive reads/writes are audited; secrets and sensitive payloads are
  excluded from logs and telemetry.
- Unit, integration, and relevant end-to-end tests cover success, denial,
  validation, retries, and concurrency.
- API documentation and versioned event schemas match the implementation.
- Metrics, traces, structured logs, failure alerts, and operator guidance exist
  for material failure paths.
- Data lifecycle, backup/restore, and migration/rollback impacts are addressed.
- CI quality and security checks pass, and remaining risks are explicitly
  accepted by an accountable owner.

## 7. Initial implementation order

1. Confirm Phase 0 health-insurance decisions and record
   architecture/threat-model decisions.
2. Scaffold the repository and CI foundation.
3. Deliver identity, member/provider, health plan, eligibility, quote, and
   coverage vertical slices.
4. Deliver prior authorization, medical claim registration, secure documents,
   adjudication, and approval.
5. Add premium collection, commission, reporting, and authorized real-time
   status updates.
6. Complete resilience/security readiness, infrastructure deployment, and
   operational handoff.

This is a staged reference implementation plan. Production use requires
jurisdiction-specific legal, actuarial, privacy, security, and operational
review.
