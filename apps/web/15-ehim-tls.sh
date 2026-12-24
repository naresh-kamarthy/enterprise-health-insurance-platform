#!/bin/sh
# TLS material for the nginx HTTPS listener at /etc/nginx/tls.
#
# Order of preference:
#   1. k8s TLS secret mounted at /etc/nginx/tls (files already present)
#   2. Let's Encrypt cert for EHIM_TLS_DOMAINS via HTTP-01 webroot
#   3. self-signed fallback so the listener always starts
#
# Real-cert issuance runs in the background: nginx must already be serving
# the ACME webroot on port 80 before certbot can complete HTTP-01, and the
# nginx master loads ssl_certificate paths at startup — so a self-signed
# cert is generated first and replaced + reloaded once LE issuance works.
set -e

TLS_DIR="${EHIM_TLS_DIR:-/etc/nginx/tls}"
ACME_WEBROOT="${EHIM_ACME_WEBROOT:-/var/www/acme}"
TLS_DOMAINS="${EHIM_TLS_DOMAINS:-}"
TLS_SAN="${EHIM_TLS_SAN:-IP:127.0.0.1,DNS:localhost}"

if [ ! -s "$TLS_DIR/tls.crt" ] || [ ! -s "$TLS_DIR/tls.key" ]; then
    mkdir -p "$TLS_DIR"
    openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
        -keyout "$TLS_DIR/tls.key" \
        -out "$TLS_DIR/tls.crt" \
        -subj "/CN=${EHIM_TLS_CN:-ehim}" \
        -addext "subjectAltName=${TLS_SAN}"
fi

[ -n "$TLS_DOMAINS" ] || exit 0
command -v certbot >/dev/null 2>&1 || exit 0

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

    # Retry: during a rollout the previous pod may still be a healthy NLB
    # target and can answer the ACME challenge incorrectly.
    attempt=0
    while [ "$attempt" -lt 5 ]; do
        if [ -d /etc/letsencrypt/live ]; then
            certbot renew --quiet && break || true
        else
            certbot certonly --webroot -w "$ACME_WEBROOT" $domain_args \
                --agree-tos --register-unsafely-without-email --non-interactive \
                --keep-until-expiring && break || true
        fi
        attempt=$((attempt + 1))
        sleep 30
    done

    first_domain=$(echo "$TLS_DOMAINS" | awk '{print $1}')
    cert_dir="/etc/letsencrypt/live/$first_domain"
    if [ -s "$cert_dir/fullchain.pem" ] && [ -s "$cert_dir/privkey.pem" ]; then
        cp "$cert_dir/fullchain.pem" "$TLS_DIR/tls.crt"
        cp "$cert_dir/privkey.pem" "$TLS_DIR/tls.key"
        nginx -s reload 2>/dev/null || true
    fi
) &
exit 0
