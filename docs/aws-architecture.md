# AWS Deployment Architecture

Target architecture for the enterprise health-insurance platform on AWS
(`ap-south-1` by default). Everything below
is defined in `infra/terraform/`; the release pipeline is
`.github/workflows/deploy.yml`; runtime configuration is
`deploy/helm/ehim/`.

## Topology

```
                         ┌──────────────────────────────┐
   Internet ──HTTPS/443──▶│  ALB (AWS Load Balancer Ctrl) │
                         │  WAFv2 (optional ACL)         │
                         └──────────────┬───────────────┘
                                        │ target-type: ip
                    ┌───────────────────▼────────────────────┐
                    │  EKS cluster (private API optional)    │
                    │                                        │
                    │  ns: ehim                              │
                    │  ├─ web (nginx SPA, 2 replicas)        │
                    │  ├─ api-gateway (2 replicas)           │
                    │  └─ 11 domain services (2 replicas ea) │
                    │     └─ probes: GET /health            │
                    └───┬──────────┬──────────┬─────────────┘
                        │          │          │
        ┌───────────────▼──┐ ┌─────▼──────┐ ┌─▼──────────────┐
        │ MSK (Kafka)      │ │ ElastiCache│ │ RDS PostgreSQL│
        │  brokers + SASL  │ │ Redis (TLS)│ │ finance ledger│
        └──────────────────┘ └────────────┘ └────────────────┘
        ┌───────────────────────────────────────────────────┐
        │ MongoDB Atlas (VPC peering / PrivateLink)          │
        │ S3 documents bucket (private, SSE-KMS)             │
        │ Secrets Manager: ehim/<env>/app-secrets           │
        │ ECR: ehim/* (12 repos, scan-on-push, immutable)    │
        └───────────────────────────────────────────────────┘
```

## Component mapping

| Concern | AWS service | Terraform resource | Notes |
|---|---|---|---|
| Compute | EKS 1.30 + managed node group | `module "eks"` | 3× `t3.large` default, autoscaler headroom 2–6 |
| Ingress / TLS | ALB via AWS Load Balancer Controller | `aws_lb_controller` IAM + Helm `className: alb` | ACM cert terminates TLS; `ssl-redirect: 443`; `/health` health checks |
| TLS certificate | ACM (DNS-validated) | `aws_acm_certificate.ehim` | Auto-validated via Route53 when `route53_zone_id` set; otherwise records output for manual creation |
| WAF | WAFv2 on ALB | annotation hook | Attach managed rule groups + rate limits via `alb.ingress.kubernetes.io/wafv2-acl-arn` |
| Container registry | ECR ×12 | `aws_ecr_repository.service` | Immutable tags, scan-on-push, lifecycle policy |
| Messaging | MSK (Kafka) | — (provision separately or add module) | `config.KAFKA_BROKERS` per env |
| Cache / sessions / rate limits | ElastiCache Redis | `aws_elasticache_replication_group.redis` | TLS in transit, at-rest encryption, failover in prod |
| Relational store | RDS PostgreSQL 17 | `aws_db_instance.postgres` | Private subnets, encrypted, automated backups (14d prod), Multi-AZ + deletion protection in prod — finance ledger per ADR-0001 |
| Document store | MongoDB Atlas | external | Replica set, field-level AES-256-GCM in app |
| Object storage | S3 | `aws_s3_bucket.documents` | Private, SSE, used by claims document pipeline |
| Secrets | Secrets Manager | `aws_secretsmanager_secret.ehim` | Shell secret `ehim/<env>/app-secrets`; services hydrate env via `@ehim/security/bootstrap` (`SECRETS_MANAGER_ARN`/`AWS_REGION`) |
| Observability | CloudWatch + Prometheus/Grafana in-cluster | — | `/metrics` scraped by Prometheus; OTLP endpoint optional |
| Edge rate limiting | Redis-backed limiter in api-gateway | — | `EDGE_RATE_LIMIT_*` env; scales with replicas |

## Request path

1. Client → ALB (ACM TLS, WAF) → `web` pods for SPA assets, `api-gateway`
   pods for `/api/*`.
2. Gateway applies edge rate limiting (Redis `INCR`/`PEXPIRE`), proxies to
   the target domain service over cluster-internal HTTP.
3. Services verify JWTs (current + previous secret during rotation),
   enforce RBAC/ABAC, and persist to MongoDB / Postgres / S3.
4. Domain events flow service → Kafka (transactional outbox) → consumers;
   DLQ topics capture poison messages.
5. Realtime claim tracking uses Socket.IO directly against service pods via
   the ALB (websocket upgrade supported natively).

## CI/CD flow

```
push to main
  └─ ci.yml: verify (typecheck/lint/test/build) → dependency-scan
       → images (build + Trivy scan, no push)
  └─ deploy.yml (environment: production, manual approval recommended):
       build-push matrix → ECR (tag = git SHA)
       → helm upgrade --install -f values-prod.yaml
         --set global.imageRegistry/imageTag/domain/... 
         --set secretsManager.arn=<sm arn>
         --set ingress.annotations...certificate-arn=<acm arn>
       → kubectl rollout status
```

Required GitHub configuration (repo **Settings → Secrets and variables →
Actions → Variables**):

| Variable | Source |
|---|---|
| `AWS_REGION` | terraform `var.aws_region` (default `ap-south-1`) |
| `AWS_ACCOUNT_ID` | AWS account |
| `AWS_DEPLOY_ROLE_ARN` | IAM role trusting GitHub OIDC (`token.actions.githubusercontent.com`) with EKS/ECR/Secrets Manager perms |
| `EKS_CLUSTER_NAME` | terraform output `cluster_name` |
| `EHIM_DOMAIN` | `var.domain_name` |
| `SECRETS_MANAGER_ARN` | terraform output `secrets_manager_arn` |
| `ACM_CERT_ARN` | terraform output `acm_certificate_arn` (optional until cert issued) |
| `MSK_BOOTSTRAP_BROKERS` | MSK cluster bootstrap brokers |
| `ELASTICACHE_URL` | terraform output `redis_endpoint` as `rediss://host:6379` |
| `S3_BUCKET_NAME` | terraform output `documents_bucket` |

## Provisioning order

1. `terraform apply` (with `domain_name`, `route53_zone_id`,
   `documents_bucket_name`) → EKS, ECR, ElastiCache, RDS, S3, Secrets
   Manager, ACM cert.
2. Populate the Secrets Manager secret:
   `aws secretsmanager put-secret-value --secret-id ehim/prod/app-secrets
   --secret-string '{"MONGODB_URI":"...","JWT_ACCESS_SECRET":"...",
   "FIELD_ENCRYPTION_KEY":"...", ...}'`
3. Install cluster add-ons: AWS LB Controller via Helm (command in
   `docs/deployment.md`; Terraform provides the IRSA role — it is not an
   EKS-managed addon), cert-manager only if you terminate TLS in-cluster
   instead of at the ALB.
4. Push images (deploy workflow does this) → `helm upgrade` via workflow
   or the `helm_install` terraform output.
5. Post-deploy: verify `/health` on every service, run smoke checks in
   `docs/operations.md`.

## Security notes

- Nodes and data stores live in **private subnets**; only the ALB is
  internet-facing. EKS API endpoint can be restricted via
  `cluster_endpoint_public_access_cidrs`.
- Secrets never enter Terraform state values or the repo: Secrets Manager
  holds them; the Kubernetes Secret is only a bootstrap shim.
- ECR tags are immutable — rollbacks pin a previous SHA.
- RDS and S3 are encrypted at rest; ElastiCache enforces TLS
  (`transit_encryption_enabled`).
- JWT rotation uses `JWT_PREVIOUS_ACCESS_SECRET` — see
  `docs/operations.md` → Secret rotation.
