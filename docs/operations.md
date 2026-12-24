# Operations runbook

Backup/restore, disaster recovery, retention, alerting, and incident
procedures for the ehim platform.

## Service health surfaces

- `GET /health` — liveness (200 = process up)
- `GET /metrics` — Prometheus RED metrics (`ehim_http_requests_total`,
  `ehim_http_request_duration_seconds`) + Node defaults
- Kubernetes: readiness/liveness probes on `/health` (Helm chart)
- Prometheus alerts: `monitoring/prometheus-rules.yml`

## Alert catalog

| Alert | Severity | Meaning | First response |
|---|---|---|---|
| `EhimsServiceDown` | critical | A service stopped responding to scrapes for 2m | Check pod restarts/logs; verify MongoDB/Redis reachability |
| `EhimsInstanceDown` | critical | Zero ehim targets scraped — whole stack or scrape config down | Check Prometheus targets page; verify compose/k8s stack is running |
| `EhimsHighErrorRate` | warning | >5% 5xx responses over 10m | Check service logs for the erroring route; look at downstream dependencies |
| `EhimsHighLatencyP95` | warning | p95 latency >2s over 10m | Check Mongo query latency, Kafka consumer lag, downstream timeouts |
| `EhimsHighMemory` | warning | RSS >1.5GiB for 15m | Check for leaks; consider vertical scaling |
| `EhimsHighCpu` | warning | CPU >80% for 15m | Scale replicas; check for hot-loop or batch job |

Route alerts to Alertmanager → PagerDuty/Opsgenie/Slack in production.
Grafana (Prometheus + Loki datasources) is the investigation UI; Loki has
all container logs labelled by `service`.

## Backup & restore

### MongoDB (Atlas — system of record)

Atlas provides continuous cloud backups. For logical dumps:

```powershell
# Full cluster dump (requires mongodump >= server version)
mongodump --uri="$env:MONGODB_URI" --archive=ehim-$(Get-Date -Format yyyyMMdd).archive --gzip

# Restore into a recovery cluster/database
mongorestore --uri="$env:MONGODB_URI" --archive=ehim-YYYYMMDD.archive --gzip --drop
```

Verify quarterly: restore the latest dump into a scratch Atlas cluster and
run smoke checks (login, member read, claim list).

### PostgreSQL (finance ledger — RDS in AWS)

- Automated backups: `backup_retention_period` (14d prod / 3d non-prod),
  point-in-time recovery enabled via automated backups.
- Manual snapshot before schema migrations:
  `aws rds create-db-snapshot --db-instance-identifier ehim-postgres --db-snapshot-identifier ehim-pre-migration-$(date +%s)`
- Restore: `aws rds restore-db-instance-from-db-snapshot` then update
  `POSTGRES_URL` secrets and redeploy finance-service.

### Kafka

Topics are event transports, not system of record — state is recoverable
from Mongo outbox/inbox collections. Retention: keep `ehim.*` topics at
7 days; DLQ topics at 30 days for investigation.

### Redis

Ephemeral only (rate-limit counters, catalogue cache, session helpers).
No backup required — safe to flush.

### S3 documents bucket

Versioning enabled + 90-day noncurrent expiry. Enable S3 Cross-Region
Replication for the documents bucket in prod for DR.

## Disaster recovery

| Tier | Data | RPO | RTO | Procedure |
|---|---|---|---|---|
| 0 — config | Git repo, Helm values, Terraform state | 0 | 1h | Re-run `terraform apply` + `helm upgrade` |
| 1 — operational | MongoDB Atlas | ≤5min (Atlas PITR) | 4h | Atlas PITR restore or region failover |
| 2 — ledger | RDS PostgreSQL | ≤5min (automated backups) | 8h | Snapshot/PITR restore, repoint `POSTGRES_URL` |
| 3 — events | Kafka + outbox/inbox in Mongo | replayable | 4h | Replay outbox relay; consumer dedupes by `eventId` |

Run a DR drill quarterly: restore Mongo + Postgres into isolated
credentials, redeploy staging, verify login → quote → claim → payment path.

## Retention & data lifecycle

- Audit log (identity-service): retain ≥ 8 years for insurance regulatory
  baseline; implement TTL/index review before production sign-off.
- KYC/claims documents (S3): retain per policy term + claims settlement
  window + statutory period; lifecycle rule expires noncurrent versions
  after 90 days.
- Processed-event inbox (`ehimprocessedevents`, `ehimmemberevents`):
  dedupe window only — safe to TTL after 30 days.
- DLQ messages: 30 days, then expire (replay first if needed — see
  `docs/eventing.md`).
- Logs (Loki): 30 days hot retention in compose; ship to S3/CloudWatch
  with 1-year retention in AWS deployments.

## Secret rotation

| Secret | Rotation procedure |
|---|---|
| `JWT_ACCESS_SECRET` | Rolling: set `JWT_PREVIOUS_ACCESS_SECRET` to the old secret on every verifier, switch `JWT_ACCESS_SECRET` to the new value, wait `ACCESS_TOKEN_TTL_SECONDS`, then unset the previous secret |
| `FIELD_ENCRYPTION_KEY` | Requires re-encryption migration — plan a maintenance window; never rotate casually |
| `MONGODB_URI` | Atlas: create new DB user, update secret, rolling restart |
| `POSTGRES_URL` / RDS password | `aws rds modify-db-instance --master-user-password`, update Secrets Manager, restart finance-service |
| `S3_ACCESS_KEY_ID/SECRET` | IAM: create new key → update secret → disable old key |
| `RAZORPAY_*` | Razorchhap dashboard → update secret → restart payments-service |
| `SECRETS_MANAGER_ARN` contents | `aws secretsmanager put-secret-value` — services pick up on restart |

## Incident quick reference

- **Login failures across users** → check identity-service logs, Redis
  connectivity (falls back to memory — rate limits become per-process),
  MongoDB Atlas status.
- **Claims stuck in review** → check `GET /api/v1/workflows/runs` output,
  Kafka consumer lag on `member-service-events` / finance consumer group,
  DLQ topics for dead-lettered events (replay per `docs/eventing.md`).
- **Payments failing** → check `PAYMENT_PROVIDER` config; mock provider
  resolves via `POST /api/v1/payments/:id/resolve-mock`; Razorpay webhook
  signature failures → verify `RAZORPAY_WEBHOOK_SECRET` and raw-body proxy.
- **Document uploads failing** → check `DOCUMENT_STORAGE_DRIVER`
  (`local` vs `s3`), `S3_BUCKET`/credentials, `DOCUMENT_MAX_UPLOAD_BYTES`,
  scanner driver (`stub`/`gemini`/`none`).
- **Events not flowing** → check `KAFKA_BROKERS` reachability; producers
  fall back to console publisher when unset; outbox rows stuck →
  re-drive per `docs/eventing.md`.
