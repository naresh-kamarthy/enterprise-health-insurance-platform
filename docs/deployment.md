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
  --set global.domain=ehim.example.com `
  --set secretsManager.arn=<arn-from-terraform-output> `
  --set secretsManager.region=ap-south-1
```

TLS is terminated at the ingress (cert-manager + Let's Encrypt when
`global.clusterIssuer` is set). Each service also supports in-process TLS via
`TLS_CERT_PATH`/`TLS_KEY_PATH` on the gateway if you terminate there instead.

## AWS infrastructure (Terraform)

`infra/terraform` provisions:

- VPC with public/private subnets across two AZs (+ NAT)
- EKS cluster (1.30) with a managed node group and addons (VPC CNI, CoreDNS,
  kube-proxy, EBS CSI, AWS Load Balancer Controller)
- ECR repositories for all 12 images (scan-on-push, lifecycle policies)
- ElastiCache Redis (encryption at rest + in transit, failover in prod)
- S3 bucket for claims documents (versioning, AES256, public access blocked)
- AWS Secrets Manager secret `ehim/<env>/app-secrets`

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

## Secrets management

Every service starts with `node --import @ehim/security/bootstrap`, which
injects secrets into `process.env` before the env schema is parsed:

| Variable | Source |
|---|---|
| `SECRETS_FILE` | JSON file (flat map or AWS `SecretString` shape) |
| `SECRETS_MANAGER_ARN` (+ optional `SECRETS_MANAGER_REGION`) | AWS Secrets Manager via default credential chain |

Pre-existing environment variables always win; with neither set it is a
no-op and the root `.env` applies. See `packages/security/src/secrets.ts`.

## Observability

- `GET /health` and `GET /metrics` on every service (unauthenticated —
  scrape internally only)
- Prometheus scrapes host-run services via `host.docker.internal` and
  compose-run services via compose DNS (`ehim-services-compose` job)
- Grafana provisioning includes Prometheus + Loki datasources
- Promtail ships container logs to Loki (`monitoring/promtail`)
- OpenTelemetry traces export when `OTEL_EXPORTER_OTLP_ENDPOINT` is set
