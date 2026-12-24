#!/bin/sh
# Ensure TLS material exists for the nginx HTTPS listener. In Kubernetes a
# TLS secret is mounted at /etc/nginx/tls (files already present → no-op);
# otherwise generate a self-signed cert so the listener always starts.
set -e

TLS_DIR="${EHIM_TLS_DIR:-/etc/nginx/tls}"
if [ ! -s "$TLS_DIR/tls.crt" ] || [ ! -s "$TLS_DIR/tls.key" ]; then
    mkdir -p "$TLS_DIR"
    openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
        -keyout "$TLS_DIR/tls.key" \
        -out "$TLS_DIR/tls.crt" \
        -subj "/CN=${EHIM_TLS_CN:-ehim}" \
        -addext "subjectAltName=${EHIM_TLS_SAN:-IP:127.0.0.1,DNS:localhost}"
fi
