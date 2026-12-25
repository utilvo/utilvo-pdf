# Utilvo Local PDF

An air-gapped, zero-upload self-hosted PDF toolkit, forensic privacy auditor, and ISO 14289-1 (PDF/UA) inspector. Every document operation executes strictly inside browser memory while the container's Nginx configuration enforces `Content-Security-Policy: connect-src 'none'` and the IETF `Client-Only-Processing: 1` response header ([`draft-ayoub-http-client-only-processing`](https://datatracker.ietf.org/doc/draft-ayoub-http-client-only-processing/)).

- **Web Suite & Technical Docs:** [utilvo.com/pdf-tools](https://utilvo.com/pdf-tools)
- **Browser vs. Server Privacy Audit Methodology:** [utilvo.com/research/browser-vs-server-pdf-audit](https://utilvo.com/research/browser-vs-server-pdf-audit)
- **Container Images:** `utilvo/utilvo-pdf:latest` (Docker Hub) & `ghcr.io/utilvo/utilvo-pdf:latest` (GHCR)

---

## Why Utilvo Local PDF?

Most browser PDF tools claim "no uploads" in marketing text without enforcing it at the HTTP security boundary. Utilvo Local PDF ships with:

1. **Verifiable Zero-Upload Isolation:** Nginx sends `Client-Only-Processing: 1`, `Content-Security-Policy: connect-src 'none'; form-action 'none'; object-src 'none'`, `COOP: same-origin`, and `COEP: require-corp`. An interactive **Zero-Upload Self-Test** inside the UI attempts a live outbound `fetch()` probe so auditors can verify network isolation directly in DevTools.
2. **Forensic PDF Privacy Auditor & Deep Sanitizer:** Scans raw PDF object streams for `/JavaScript`, `/JS`, `/OpenAction`, `/Launch`, stacked incremental `%%EOF` revisions (unredacted history), XMP/Info metadata leaks, embedded `/Filespec` attachments, and external `/URI` links — plus 1-click full-rebuild sanitization.
3. **ISO 14289-1 (PDF/UA) Quick Inspector:** Checks `/StructTreeRoot`, `/MarkInfo /Marked true`, `/Lang`, `/DisplayDocTitle`, `/Outlines`, and embedded `/FontFile*` streams for EU EAA / ADA Title II document accessibility readiness.
4. **Hardened Non-Root Air-Gapped Container:** Built on `nginxinc/nginx-unprivileged:1.27-alpine` (UID `101`), compatible with `read_only: true` and `cap_drop: [ALL]`, zero external fonts or CDN calls, multi-arch (`linux/amd64` + `linux/arm64`).

---

## Quick Comparison (Self-Hosted PDF Architectures)

| Capability | Utilvo Local PDF | BentoPDF (`simple`) | Stirling-PDF |
| :--- | :--- | :--- | :--- |
| **Execution Model** | 100% Client-Side (Browser Memory) | 100% Client-Side (Browser Memory) | Server-Side (Java / LibreOffice) |
| **Enforced `CSP: connect-src 'none'`** | Yes (Nginx + live UI self-test) | No | N/A (uploads to server) |
| **`Client-Only-Processing: 1` Header** | Yes (IETF draft compliant) | No | No |
| **Forensic Privacy & `%%EOF` Auditor** | Built-in + 1-click Deep Sanitizer | No | Partial (metadata strip) |
| **ISO 14289-1 (PDF/UA) Inspector** | Built-in | No | No |
| **Container Runtime** | Non-root Alpine Nginx (`read_only`) | Alpine Nginx | JVM + LibreOffice (~1 GB+) |
| **Air-Gapped Offline Support** | 100% (0 external requests) | Yes | Yes |

---

## Included Tools

- **Privacy & Compliance:** Forensic PDF Privacy Auditor · ISO 14289-1 (PDF/UA) Inspector · Deep Metadata & History Sanitizer · Live Zero-Upload CSP Self-Test
- **Core PDF Operations:** Merge PDFs · Split / Extract Page Ranges & Burst to ZIP · Rotate & Delete Pages · Compress & Optimize (Lossless Object Streams or Raster DPI/JPEG) · Text Watermarks (Diagonal or Tiled) · Page Numbering
- **Convert & Extract:** Images (PNG/JPG/WebP) to PDF · PDF to PNG/JPG (1x–3x DPI + ZIP) · Plain-Text Extraction

---

## Quick Start (Docker)

```bash
docker run -d \
  --name utilvo-pdf \
  --restart unless-stopped \
  --read-only \
  --cap-drop=ALL \
  --security-opt no-new-privileges:true \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  --tmpfs /var/cache/nginx:rw,noexec,nosuid,size=16m \
  -p 8080:8080 \
  utilvo/utilvo-pdf:latest
```

Or with Docker Compose:

```bash
docker compose up -d
```

Open `http://localhost:8080` and verify headers with:

```bash
curl -I http://localhost:8080
```

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DISABLE_IPV6` | `false` | Set to `true` on IPv4-only hosts without IPv6 kernel support |
| `DISABLE_INDEXING` | `false` | Set to `true` to add `X-Robots-Tag: noindex, nofollow` on internal deployments |

---

## Deployment Templates Included

- **Coolify:** [`deploy/coolify/utilvo-pdf.yaml`](deploy/coolify/utilvo-pdf.yaml)
- **Dokploy:** [`deploy/dokploy/`](deploy/dokploy/)
- **Unraid Community Applications:** [`deploy/unraid/utilvo-pdf.xml`](deploy/unraid/utilvo-pdf.xml)
- **Portainer:** [`deploy/portainer/template.json`](deploy/portainer/template.json)
- **Proxmox VE:** [`deploy/proxmox/utilvo-pdf.sh`](deploy/proxmox/utilvo-pdf.sh)
- **Kubernetes / Helm:** [`helm/utilvo-pdf/`](helm/utilvo-pdf/)

---

## License

GNU Affero General Public License v3.0 ([`LICENSE`](LICENSE)).
