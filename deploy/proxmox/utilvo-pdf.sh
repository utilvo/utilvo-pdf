#!/usr/bin/env bash
# Proxmox VE LXC / Docker quick deployment blueprint for Utilvo Local PDF
# Project: https://utilvo.com/pdf-tools | Repo: https://github.com/utilvo/utilvo-pdf
set -euo pipefail

CONTAINER_NAME="${CONTAINER_NAME:-utilvo-pdf}"
HOST_PORT="${HOST_PORT:-8080}"
IMAGE="${IMAGE:-ghcr.io/utilvo/utilvo-pdf:latest}"

docker pull "${IMAGE}"
docker rm -f "${CONTAINER_NAME}" 2>/dev/null || true
docker run -d \
  --name "${CONTAINER_NAME}" \
  --restart unless-stopped \
  --read-only \
  --cap-drop=ALL \
  --security-opt no-new-privileges:true \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  --tmpfs /var/cache/nginx:rw,noexec,nosuid,size=16m \
  -p "${HOST_PORT}:8080" \
  "${IMAGE}"

echo "Utilvo Local PDF running at http://$(hostname -I | awk '{print $1}'):${HOST_PORT}"
