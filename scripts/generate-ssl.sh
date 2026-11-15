#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SSL_DIR="${PROJECT_ROOT}/nginx/ssl"

echo "Creating SSL directory: ${SSL_DIR}"
mkdir -p "${SSL_DIR}"

echo "Generating self-signed TLS certificate..."
openssl req -x509 \
  -nodes \
  -days 365 \
  -newkey rsa:2048 \
  -keyout "${SSL_DIR}/server.key" \
  -out "${SSL_DIR}/server.crt" \
  -subj "/C=US/ST=State/L=City/O=HotelBooking/CN=localhost"

chmod 600 "${SSL_DIR}/server.key"
chmod 644 "${SSL_DIR}/server.crt"

echo ""
echo "✓ SSL certificate generated successfully"
echo "  Certificate : ${SSL_DIR}/server.crt"
echo "  Private key : ${SSL_DIR}/server.key"
echo ""
echo "NOTE: This is a self-signed certificate for development/testing only."
echo "      Use a CA-issued certificate (e.g. Let's Encrypt) in production."
