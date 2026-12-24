# ADR 0001: PostgreSQL for the finance ledger domain

- Status: Accepted (infrastructure provisioned; domain migration phased)
- Date: 2026-12-23

## Context

The platform specification lists "PostgreSQL (where applicable then use)"
alongside MongoDB Atlas. All domain services currently persist to MongoDB.
The finance domain (commissions, premium ledger, regulatory reporting)
involves double-entry-style bookkeeping where relational integrity —
foreign keys, balance constraints, transactional multi-row writes, and
ad-hoc analytical queries — matters more than document flexibility.

## Decision

Adopt PostgreSQL as the system of record for the **finance ledger** domain
(first consumer: commission and premium-payment ledger entries in
`finance-service`). MongoDB remains the system of record for document and
operational stores (members, policies, claims, KYC documents, outbox/inbox).

## Infrastructure (provisioned)

- Local: `postgres` service in `docker-compose.yml` (port 5432, healthcheck).
- AWS: `aws_db_instance.postgres` in `infra/terraform` (RDS PostgreSQL 17,
  private subnets, encryption at rest, automated backups, Multi-AZ and
  deletion protection in prod).

## Migration phases

1. **Phase 1 (this change):** provision PostgreSQL in compose + Terraform;
   add connection config (`POSTGRES_URL`) and schema/migration tooling.
2. **Phase 2:** implement the ledger schema (append-only journal entries,
   accounts, postings with `CHECK (debits = credits)` enforced in SQL) and a
   `pg`-backed repository behind the existing finance repository port.
3. **Phase 3:** dual-write or cut over commission/premium ledger writes;
   backfill from Mongo; keep Mongo collections read-only for audit history.
4. **Phase 4:** reporting queries move to SQL views; retire Mongo ledger
   collections after a reconciliation window.

## Consequences

- Finance gains ACID multi-row transactions and constraint enforcement that
  MongoDB cannot express as cleanly.
- One additional datastore to operate (backups, patching, connection pools).
- Services stay loosely coupled: only `finance-service` connects to Postgres.
- Eventing is unchanged — ledger writes continue to emit domain events via
  the transactional outbox (Postgres-side outbox table in Phase 2+).
