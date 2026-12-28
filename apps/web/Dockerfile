# syntax=docker/dockerfile:1
#
# Builds the Vite SPA and serves it with nginx. /api/* is reverse-proxied to
# the api-gateway so the browser only ever talks to one origin.
#
# Realtime sockets (claims/member) connect directly to their service origins
# in `vite dev`; production builds use the same-origin /claims-socket/ and
# /member-socket/ nginx proxies instead (EHIM_*_UPSTREAM env vars).

ARG NODE_VERSION=26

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

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app

ARG VITE_CLAIMS_SERVICE_URL
ARG VITE_MEMBER_SERVICE_URL
# Public path prefix the SPA is served under — must match the nginx
# /careshield/ location. Empty/'/' serves at the domain root.
ARG VITE_BASE_PATH=/careshield/
ENV VITE_CLAIMS_SERVICE_URL=${VITE_CLAIMS_SERVICE_URL} \
    VITE_MEMBER_SERVICE_URL=${VITE_MEMBER_SERVICE_URL} \
    VITE_BASE_PATH=${VITE_BASE_PATH}

COPY --from=deps /app ./
COPY . .

RUN npm run build:packages && npm run build -w @ehim/web

FROM nginx:1.27-alpine AS runtime
# Pull the latest Alpine security fixes (brotli, openssl) over the pinned base.
RUN apk upgrade --no-cache && apk add --no-cache openssl
# Default empty so envsubst always substitutes ${EHIM_HTTP_ACTION} (Kubernetes
# sets it to an HTTP->HTTPS redirect; unset would leave a literal placeholder).
# EHIM_TLS_DOMAINS empty = self-signed only (compose/local); Kubernetes sets
# the public IPs + nip.io names so acme.sh can fetch a real Let's Encrypt
# "shortlived" cert (the only profile that covers IP identifiers).
ENV EHIM_HTTP_ACTION="" \
    EHIM_TLS_DOMAINS="" \
    EHIM_ACME_WEBROOT=/var/www/acme \
    EHIM_CLAIMS_UPSTREAM="" \
    EHIM_MEMBER_UPSTREAM=""
RUN mkdir -p /var/www/acme
# nginx envsubst template — EHIM_NGINX_RESOLVER must be set (compose: 127.0.0.11,
# Kubernetes: kube-dns ClusterIP) or the rendered resolver line is invalid.
COPY apps/web/nginx.conf /etc/nginx/templates/default.conf.template
# Shared server-block config included by the HTTP and HTTPS listeners.
COPY apps/web/ehim-app.conf /etc/nginx/snippets/ehim-app.conf
# Generates a self-signed TLS cert at /etc/nginx/tls when none is mounted.
COPY --chmod=755 apps/web/15-ehim-tls.sh /docker-entrypoint.d/15-ehim-tls.sh
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80 443
