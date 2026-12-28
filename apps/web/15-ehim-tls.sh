#!/bin/sh
# TLS material for the nginx HTTPS listener at /etc/nginx/tls.
#
# Order of preference:
#   1. k8s TLS secret mounted at /etc/nginx/tls (files already present)
#   2. Let's Encrypt cert for EHIM_TLS_DOMAINS via acme.sh HTTP-01 webroot
#   3. self-signed fallback so the listener always starts
#
# acme.sh (not certbot) is used because IP-address identifiers require the
# ACME "shortlived" profile, which needs certbot >= 5.4 — Alpine ships 3.x.
# LE IP certs live ~160h, so a background loop re-runs `acme.sh renew`
# (which honors the ARI window and re-installs + reloads via --install-cert)
# every 12h for the lifetime of the container.
#
# Real-cert issuance runs in the background: nginx must already be serving
# the ACME webroot on port 80 before the CA can complete HTTP-01, and the
# nginx master loads ssl_certificate paths at startup — so a self-signed
# cert is generated first and replaced + reloaded once LE issuance works.
set -e

TLS_DIR="${EHIM_TLS_DIR:-/etc/nginx/tls}"
ACME_WEBROOT="${EHIM_ACME_WEBROOT:-/var/www/acme}"
TLS_DOMAINS="${EHIM_TLS_DOMAINS:-}"
TLS_SAN="${EHIM_TLS_SAN:-IP:127.0.0.1,DNS:localhost}"
ACME_HOME="${EHIM_ACME_HOME:-/root/.acme.sh}"
ACME_SH="${EHIM_ACME_SH:-/opt/acme.sh/acme.sh}"

if [ ! -s "$TLS_DIR/tls.crt" ] || [ ! -s "$TLS_DIR/tls.key" ]; then
    mkdir -p "$TLS_DIR"
    openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
        -keyout "$TLS_DIR/tls.key" \
        -out "$TLS_DIR/tls.crt" \
        -subj "/CN=${EHIM_TLS_CN:-ehim}" \
        -addext "subjectAltName=${TLS_SAN}"
fi

[ -n "$TLS_DOMAINS" ] || exit 0

if [ ! -f "$ACME_SH" ]; then
    mkdir -p "$(dirname "$ACME_SH")"
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL https://raw.githubusercontent.com/acmesh-official/acme.sh/master/acme.sh -o "$ACME_SH"
    else
        wget -q https://raw.githubusercontent.com/acmesh-official/acme.sh/master/acme.sh -O "$ACME_SH"
    fi
    chmod +x "$ACME_SH" 2>/dev/null || true
fi
# No ACME client -> keep the self-signed cert rather than failing startup.
[ -s "$ACME_SH" ] || exit 0

(
    # Wait for nginx to accept connections on port 80.
    i=0
    while [ "$i" -lt 90 ]; do
        nc -z 127.0.0.1 80 2>/dev/null && break
        i=$((i + 1))
        sleep 2
    done

    domain_args=""
    for d in $TLS_DOMAINS; do domain_args="$domain_args -d $d"; done
    first_id=$(echo "$TLS_DOMAINS" | awk '{print $1}')

    acme() { "$ACME_SH" --home "$ACME_HOME" "$@"; }

    # Retry: during a rollout the previous pod may still be a healthy NLB
    # target and can answer the ACME challenge incorrectly (the token file
    # only exists on this pod's filesystem). Keep trying for ~10 minutes so
    # issuance survives the rollout window before falling back to the
    # hourly retry loop below.
    attempt=0
    issued=0
    while [ "$attempt" -lt 30 ]; do
        if acme --list 2>/dev/null | grep -q "$first_id"; then
            acme renew -d "$first_id" >/dev/null 2>&1 && issued=1 && break || true
        else
            acme --issue $domain_args -w "$ACME_WEBROOT" \
                --server letsencrypt --cert-profile shortlived \
                >/dev/null 2>&1 && issued=1 && break || true
        fi
        attempt=$((attempt + 1))
        sleep 20
    done

    # Deploy the cert into nginx's TLS dir and reload; --install-cert also
    # records these paths + the reloadcmd in the renewal conf so every
    # subsequent `acme.sh renew` re-installs and reloads automatically.
    if [ "$issued" = 1 ]; then
        acme --install-cert -d "$first_id" \
            --fullchain-file "$TLS_DIR/tls.crt" \
            --key-file "$TLS_DIR/tls.key" \
            --reloadcmd "/usr/sbin/nginx -s reload" >/dev/null 2>&1 || true
    fi

    # LE shortlived certs expire after ~160h — keep renewing for the life
    # of the container (replaces the cron job acme.sh would normally install).
    # If the initial issuance lost the rollout race and no cert exists yet,
    # retry hourly until one is issued — otherwise the pod would serve the
    # self-signed fallback forever.
    while :; do
        sleep 3600
        if acme --list 2>/dev/null | grep -q "$first_id"; then
            acme renew >/dev/null 2>&1 || true
        elif acme --issue $domain_args -w "$ACME_WEBROOT" \
                --server letsencrypt --cert-profile shortlived \
                >/dev/null 2>&1; then
            acme --install-cert -d "$first_id" \
                --fullchain-file "$TLS_DIR/tls.crt" \
                --key-file "$TLS_DIR/tls.key" \
                --reloadcmd "/usr/sbin/nginx -s reload" >/dev/null 2>&1 || true
        fi
    done
) &
exit 0
