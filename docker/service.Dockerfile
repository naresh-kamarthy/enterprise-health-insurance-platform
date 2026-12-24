# syntax=docker/dockerfile:1
#
# Shared multi-stage Dockerfile for every @ehim domain service.
#
#   docker build -f docker/service.Dockerfile \
#     --build-arg SERVICE=identity-service -t ehim/identity-service .
#
# The build context is the repository root because services consume the
# workspace packages (@ehim/contracts, @ehim/eventing, @ehim/observability,
# @ehim/security) which are compiled to dist/ before the service itself.

ARG NODE_VERSION=26

# ---------------------------------------------------------------------------
# deps — full lockfile install (devDependencies required for tsc builds)
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/agent-service/package.json services/agent-service/
COPY services/api-gateway/package.json services/api-gateway/
COPY services/claims-service/package.json services/claims-service/
COPY services/coverage-service/package.json services/coverage-service/
COPY services/finance-service/package.json services/finance-service/
COPY services/identity-service/package.json services/identity-service/
COPY services/member-service/package.json services/member-service/
COPY services/payments-service/package.json services/payments-service/
COPY services/product-service/package.json services/product-service/
COPY services/provider-service/package.json services/provider-service/
COPY services/quote-service/package.json services/quote-service/
COPY packages/contracts/package.json packages/contracts/
COPY packages/eventing/package.json packages/eventing/
COPY packages/observability/package.json packages/observability/
COPY packages/security/package.json packages/security/

RUN npm ci

# ---------------------------------------------------------------------------
# build — compile shared packages then the requested service
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
ARG SERVICE

COPY --from=deps /app ./
COPY . .

RUN test -n "$SERVICE" \
    && npm run build:packages \
    && npm run build -w "@ehim/${SERVICE}"

# ---------------------------------------------------------------------------
# runtime — production deps only, non-root, service dir as workdir so the
# --env-file-if-exists=../../.env convention keeps working
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runtime
WORKDIR /app
ARG SERVICE
ENV NODE_ENV=production \
    NODE_OPTIONS=--enable-source-maps

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/agent-service/package.json services/agent-service/
COPY services/api-gateway/package.json services/api-gateway/
COPY services/claims-service/package.json services/claims-service/
COPY services/coverage-service/package.json services/coverage-service/
COPY services/finance-service/package.json services/finance-service/
COPY services/identity-service/package.json services/identity-service/
COPY services/member-service/package.json services/member-service/
COPY services/payments-service/package.json services/payments-service/
COPY services/product-service/package.json services/product-service/
COPY services/provider-service/package.json services/provider-service/
COPY services/quote-service/package.json services/quote-service/
COPY packages/contracts/package.json packages/contracts/
COPY packages/eventing/package.json packages/eventing/
COPY packages/observability/package.json packages/observability/
COPY packages/security/package.json packages/security/

COPY --from=build /app/node_modules ./node_modules

# Prune devDependencies (typescript, vitest, oxlint, ...) from the copied
# production tree.
RUN npm prune --omit=dev

COPY --from=build /app/packages ./packages
COPY --from=build /app/services/${SERVICE} ./services/${SERVICE}

USER node
WORKDIR /app/services/${SERVICE}
EXPOSE 3000

# PORT is set per-service via environment; the default lives in
# src/config/env.ts compiled into dist.
# --import @ehim/security/bootstrap hydrates secrets from SECRETS_FILE /
# AWS Secrets Manager before the env schema parses (matches the npm
# dev/start scripts). Real env vars always take precedence.
CMD ["node", "--import", "@ehim/security/bootstrap", "--env-file-if-exists=../../.env", "dist/server.js"]
