# Stage 1: Build pure static WebAssembly / TypeScript bundle (zero external CDN calls)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src

# Copy pdf.js worker locally into public/ so runtime stays 100% air-gapped (0 CDN fetches)
RUN cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/pdf.worker.min.mjs
RUN npm run build

# Stage 2: Hardened non-root Alpine Nginx (< 25 MB, read-only rootfs compatible)
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner

LABEL org.opencontainers.image.title="Utilvo Local PDF" \
      org.opencontainers.image.description="Air-gapped self-hosted PDF toolkit, forensic privacy auditor & PDF/UA inspector enforcing CSP connect-src 'none' and IETF Client-Only-Processing." \
      org.opencontainers.image.url="https://utilvo.com/pdf-tools" \
      org.opencontainers.image.source="https://github.com/utilvo/utilvo-pdf" \
      org.opencontainers.image.documentation="https://utilvo.com/research/browser-vs-server-pdf-audit" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.vendor="Utilvo"

USER root
RUN mkdir -p /tmp/nginx-conf && chown -R 101:101 /tmp/nginx-conf /usr/share/nginx/html
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY nginx/entrypoint.sh /docker-entrypoint-custom.sh
RUN chmod +x /docker-entrypoint-custom.sh

COPY --from=builder --chown=101:101 /app/dist /usr/share/nginx/html

USER 101

ENV DISABLE_IPV6=false \
    DISABLE_INDEXING=false \
    PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

ENTRYPOINT ["/docker-entrypoint-custom.sh"]
CMD ["nginx", "-g", "daemon off;"]
