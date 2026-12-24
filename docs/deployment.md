# Deployment

Production-oriented delivery for the enterprise health-insurance platform:
container images, Docker Compose for local/full-stack runs, a Helm chart for
Kubernetes, Terraform for the AWS substrate, GitHub Actions CI with dependency
and image scanning, and Prometheus/Grafana/Loki observability.

## Container images

Every service shares `docker/service.Dockerfile` (multi-stage, non-root
`node` user, production deps only). The web SPA has its own Dockerfile that
builds the Vite bundle and serves it via nginx with an `/api` reverse proxy
to the gateway.

```powershell
# Build one service image (context is the repo root — workspace packages are
# compiled first inside the image)
docker build -f docker/service.Dockerfile --build-arg SERVICE=identity-service -t ehim/identity-service:dev .

# Build the web image
docker build -f apps/web/Dockerfile -t ehim/web:dev .
```

`SERVICE` accepts any workspace folder name (`api-gateway`, `identity-service`,
`member-service`, `provider-service`, `product-service`, `quote-service`,
`coverage-service`, `claims-service`, `payments-service`, `finance-service`,
`agent-service`).

## Docker Compose (full stack)

`docker-compose.yml` now runs the whole platform: Kafka, Redis, Prometheus,
Grafana, Loki, Promtail, the gateway, all eleven domain services, and the web
SPA.

```powershell
docker compose up -d --build
```

- Web SPA: <http://localhost:8080> (nginx proxies `/api` to the gateway)
- Gateway API: <http://localhost:3001>
- Prometheus: <http://localhost:9090> · Grafana: <http://localhost:3000>
- Loki: <http://localhost:3100>

Copy `.env.example` to `.env` first and fill in `MONGODB_URI`,
`JWT_ACCESS_SECRET`, and `FIELD_ENCRYPTION_KEY`. Compose overrides the
service-to-service URLs to the internal Docker DNS names automatically.

> Realtime note: the browser connects Socket.IO directly to the claims and
> member service origins (`VITE_CLAIMS_SERVICE_URL`, `VITE_MEMBER_SERVICE_URL`
> are baked into the web image at build time). In compose those ports are not
> published by default — publish `3008`/`3003` or set the `VITE_*` values to
> your deployed hostnames before building `ehim/web`.

## Kubernetes (Helm)

Chart: `deploy/helm/ehim`. It renders a Deployment + ClusterIP Service per
entry in `values.yaml -> services`, a shared ConfigMap/Secret, probes on
`/health`, an ingress for the SPA + `/api`, and an optional cert-manager
ClusterIssuer.

```powershell
helm lint deploy/helm/ehim
helm template ehim deploy/helm/ehim `
  --set secrets.MONGODB_URI=<uri> `
  --set secrets.JWT_ACCESS_SECRET=<secret> `
  --set secrets.FIELD_ENCRYPTION_KEY=<64-hex>

helm upgrade --install ehim deploy/helm/ehim -n ehim --create-namespace `
  --set global.imageRegistry=<account>.dkr.ecr.ap-south-1.amazonaws.com `
  --set global.domain=ehim.careshield.com `
  --set secretsManager.arn=<arn-from-terraform-output> `
  --set secretsManager.region=ap-south-1
```

TLS is terminated at the ingress (cert-manager + Let's Encrypt when
`global.clusterIssuer` is set). Each service also supports in-process TLS via
`TLS_CERT_PATH`/`TLS_KEY_PATH` on the gateway if you terminate there instead.

### AWS production values

`deploy/helm/ehim/values-prod.yaml` targets EKS + the AWS Load Balancer
Controller (`ingress.className: alb`), ACM-terminated TLS, and Secrets
Manager bootstrap. Deploy-time values are injected by the deploy workflow —
see `.github/workflows/deploy.yml` and `docs/aws-architecture.md` for the
full variable list and provisioning order.

## AWS infrastructure (Terraform)

`infra/terraform` provisions:

- VPC with public/private subnets across two AZs (+ NAT)
- EKS cluster with a managed node group and addons (VPC CNI, CoreDNS,
  kube-proxy, EBS CSI). The AWS Load Balancer Controller is installed via
  Helm (it is not an EKS-managed addon):

  ```bash
  helm repo add eks https://aws.github.io/eks-charts
  helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
    -n kube-system --set clusterName=ehim \
    --set serviceAccount.create=true \
    --set serviceAccount.name=aws-load-balancer-controller \
    --set 'serviceAccount.annotations.eks\.amazonaws\.com/role-arn=<lb-controller-role-arn>'
  ```

  Terraform also creates an EKS access entry granting the deploying IAM
  identity cluster-admin (`aws_eks_access_entry.deployer` +
  `AmazonEKSClusterAdminPolicy` association).
- ECR repositories for all 12 images (scan-on-push, lifecycle policies)
- ElastiCache Redis (encryption at rest + in transit, failover in prod)
- S3 bucket for claims documents (versioning, AES256, public access blocked)
- AWS Secrets Manager secret `ehim/<env>/app-secrets`
- ACM certificate for `domain_name` (DNS-validated; Route53 records managed
  automatically when `route53_zone_id` is set, otherwise emitted as the
  `acm_validation_records` output)
- RDS PostgreSQL for the finance ledger (see `docs/adr/0001-postgresql-finance-ledger.md`)

```powershell
cd infra/terraform
terraform init            # configure an S3 backend first for team use
terraform plan -var documents_bucket_name=ehim-docs-<account>-prod
terraform apply
```

The `helm_install` output prints the ready-to-run install command. Populate
the Secrets Manager secret with `aws secretsmanager put-secret-value` —
services fetch it at boot via `@ehim/security/bootstrap`
(`SECRETS_MANAGER_ARN`/`SECRETS_MANAGER_REGION`), so no secret values pass
through Helm values or pod env in that mode.

## CI (GitHub Actions)

`.github/workflows/ci.yml`:

- `verify` — npm ci, shared package build, typecheck, oxlint, unit tests
  against a single-node MongoDB replica set (transactions require it), and a
  full workspace build
- `dependency-scan` — `npm audit --audit-level=critical` + Trivy filesystem
  scan (CRITICAL/HIGH)
- `images` / `web-image` — build every container image with GitHub Actions
  cache and scan each with Trivy

`.github/workflows/deploy.yml` (push to `main` / manual dispatch, gated by
the `production` environment): builds and pushes all 12 images to ECR tagged
with the commit SHA, then runs `helm upgrade --install` with
`values-prod.yaml` and the managed-service endpoints/ARNs from repo
variables. See `docs/aws-architecture.md` for the required variables.

## Secrets management

Every service starts with `node --import @ehim/security/bootstrap`, which
injects secrets into `process.env` before the env schema is parsed:

| Variable | Source |
|---|---|
| `SECRETS_FILE` | JSON file (flat map or AWS `SecretString` shape) |
| `SECRETS_MANAGER_ARN` (+ optional `SECRETS_MANAGER_REGION`) | AWS Secrets Manager via default credential chain |

Pre-existing environment variables always win; with neither set it is a
no-op and the root `.env` applies. See `packages/security/src/secrets.ts`.

## Edge security

The gateway enforces distributed rate limiting before proxying
(`platform/rateLimit.ts`): a global per-IP ceiling
(`EDGE_RATE_LIMIT_MAX`, default 600/min) plus a tighter limit on
`/api/v1/auth` (`AUTH_EDGE_RATE_LIMIT_MAX`, default 120/min). Counters are
shared across replicas via `REDIS_URL` (Redis `INCR`+`PEXPIRE`) with a
per-process memory fallback; `/health` and `/metrics` are exempt. Identity
keeps its own stricter per-route auth limits on top.

## Observability

- `GET /health` and `GET /metrics` on every service (unauthenticated —
  scrape internally only)
- Prometheus scrapes host-run services via `host.docker.internal` and
  compose-run services via compose DNS (`ehim-services-compose` job)
- Grafana provisioning includes Prometheus + Loki datasources
- Promtail ships container logs to Loki (`monitoring/promtail`)
- OpenTelemetry traces export when `OTEL_EXPORTER_OTLP_ENDPOINT` is set
- Alerting rules: `monitoring/prometheus-rules.yml` (service down, error
  rate, p95 latency, memory/CPU) — route via Alertmanager in production
- Ops runbooks (backup/restore, DR, retention, secret rotation, incident
  response): `docs/operations.md`

## Data stores

- **MongoDB (Atlas)** — system of record for all document/operational data
- **PostgreSQL** — finance ledger domain (see
  `docs/adr/0001-postgresql-finance-ledger.md`); local compose service on
  :5432, RDS in Terraform. Connect via `POSTGRES_URL`.
