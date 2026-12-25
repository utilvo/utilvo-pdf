# Security Policy

## Architectural Guarantee

Utilvo Local PDF processes all documents locally inside browser memory. The official container image enforces:

- `Client-Only-Processing: 1` (`draft-ayoub-http-client-only-processing`)
- `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'self';`
- Non-root runtime (`UID 101`), `read_only: true` root filesystem, and `cap_drop: [ALL]`.

## Reporting a Vulnerability

Please report security issues (including any CSP bypass, unintended network request, or parser issue) privately to **info@utilvo.com** with reproduction steps and a sanitized sample file.
