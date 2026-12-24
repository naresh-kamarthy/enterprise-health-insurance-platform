# Security controls mapping

How the platform addresses OWASP ASVS-aligned controls and the OWASP API
Security Top 10. This is a reference for reviewers/assessors — it maps
controls to implementation, not a certification claim.

## OWASP API Security Top 10 (2023)

| Risk | Control | Implementation |
|---|---|---|
| API1 Broken Object Level Authorization | Per-record ownership/org checks | Claims ABAC engine (`@ehim/security/abac`, default-deny), member/provider scoping in services, agent-scoped finance ledger |
| API2 Broken Authentication | Short-lived JWT + rotating refresh tokens, reuse detection, TOTP MFA, HttpOnly cookie | `identity-service` auth module; `REFRESH_REUSE_DETECTED` revokes session family |
| API3 Broken Object Property Level Auth | Zod request/response contracts, field-level PII encryption | `packages/contracts`, `@ehim/security` AES-256-GCM |
| API4 Unrestricted Resource Consumption | Edge + auth rate limits, body-size limits, proxy timeouts | `api-gateway/platform/rateLimit.ts` (Redis-backed), `express.json({limit})`, `GATEWAY_PROXY_TIMEOUT_MS` |
| API5 Broken Function Level Authorization | RBAC (`requireRole`) + ABAC for sensitive ops | `platform/auth.ts`, `@ehim/security/abac`, claims policies |
| API6 Unrestricted Access to Sensitive Business Flows | Workflow engine guards, approval limits, auto-adjudication caps | `claims` workflows/triage, `CLAIMS_APPROVAL_LIMIT_PAISE`, `CLAIMS_AUTO_ADJUDICATION_*` |
| API7 Server Side Request Forgery | No user-controlled outbound URLs; downstream URLs are env config | gateway `platform/proxy.ts` fixed route table |
| API8 Security Misconfiguration | Helmet, CORS allowlist, `x-powered-by` off, env validation (Zod), non-root containers | gateway `app.ts`, per-service `config/env.ts`, Dockerfiles |
| API9 Improper Inventory Management | Versioned API (`/api/v1`), OpenAPI 3.1 docs, undocumented routes 404 | `docs/api/openapi.yaml`, gateway docs router |
| API10 Unsafe Consumption of APIs | Zod-validated downstream responses, timeouts, circuit-free fail-fast | `*.downstream.ts` parsers in services |

## OWASP ASVS-aligned highlights

- **V2 Authentication**: password hashing (argon2/bcrypt per
  `auth.passwords.ts`), MFA TOTP, session revocation, email verification
  for self-registered accounts, admin approval gate (`PENDING` → `ACTIVE`).
- **V3 Session management**: opaque refresh tokens (hashed at rest),
  rotation on every refresh, reuse detection, secure cookie flags
  (`AUTH_COOKIE_SECURE`).
- **V4 Access control**: RBAC + ABAC (default-deny), resource-level
  ownership checks.
- **V5 Validation**: Zod schemas on every boundary; sanitized errors
  (`{error:{code,message}}`).
- **V6 Cryptography**: AES-256-GCM field-level PII encryption with
  `ehim-enc-v1:` envelope, HMAC deterministic lookups, separate
  `FIELD_ENCRYPTION_KEY` (never reused JWT secret), TLS option at gateway
  and ingress.
- **V7 Error handling**: typed error codes, no stack traces to clients.
- **V8 Data protection**: PII encrypted before MongoDB, `.env` gitignored,
  secrets via `SECRETS_FILE`/AWS Secrets Manager bootstrap.
- **V9 Communications**: HTTPS at edge (ingress/gateway TLS), secure
  cookies, CORS allowlist.
- **V10 Malicious code**: dependency + container scanning in CI (npm audit,
  Trivy), lockfile-pinned exact versions.
- **V11 Business logic**: jurisdiction-aware rules, approval limits,
  separation of duties in claims review.
- **V12 Files/resources**: document upload size caps, S3 private bucket,
  malware-scan seam (`DOCUMENT_SCANNER_DRIVER`).
- **V13 API**: rate limiting, auth on all domain routes, OpenAPI contract.
- **V14 Configuration**: env schema validation fails fast, no secrets in
  repo, per-service config boundaries.

## Known gaps / follow-ups

- JWT secret rotation needs dual-secret verification support.
- `FIELD_ENCRYPTION_KEY` rotation requires a re-encryption migration.
- Formal penetration test and ASVS verification audit are organizational
  activities outside this codebase.
