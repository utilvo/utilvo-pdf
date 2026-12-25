# Utilvo Local PDF (v2.0 — MIT License)

An **MIT-licensed**, air-gapped, zero-upload self-hosted PDF toolkit, **true pixel-burn redactor**, **visual/text PDF diff engine**, **LLM/RAG PDF-to-Markdown extractor**, **forensic privacy auditor**, and **ISO 14289-1 (PDF/UA) accessibility inspector**.

Every document operation executes strictly inside browser memory while the container's Nginx configuration enforces `Content-Security-Policy: connect-src 'none'` and the IETF `Client-Only-Processing: 1` response header ([`draft-ayoub-http-client-only-processing`](https://datatracker.ietf.org/doc/draft-ayoub-http-client-only-processing/)).

- **Web Suite & Documentation:** [utilvo.com/pdf-tools](https://utilvo.com/pdf-tools)
- **Browser vs. Server Privacy Audit Methodology:** [utilvo.com/research/browser-vs-server-pdf-audit](https://utilvo.com/research/browser-vs-server-pdf-audit)
- **Multi-Arch Container Images (`linux/amd64`, `linux/arm64`):** `ghcr.io/utilvo/utilvo-pdf:latest` & `utilvo/utilvo-pdf:latest`

---

## Architecture Comparison

| Capability | Utilvo Local PDF v2.0 | BentoPDF (`simple`) | Stirling-PDF |
| :--- | :--- | :--- | :--- |
| **License** | **MIT (100% Permissive, No Dual-License)** | AGPL-3.0 / Commercial | MIT / Enterprise tiers |
| **Execution Model** | 100% Browser Memory (Zero Uploads) | Browser Memory | Server-Side (Java / LibreOffice) |
| **Enforced `CSP: connect-src 'none'`** | **Yes (Nginx + Live UI Self-Test)** | No | N/A |
| **`Client-Only-Processing: 1` Header** | **Yes (IETF Draft)** | No | No |
| **True Pixel-Burn Redaction + Verification** | **Built-in (verifies 0 chars remain)** | No | Server-side |
| **Visual Pixel & Text PDF Diff** | **Built-in** | No | No |
| **PDF-to-Markdown (LLM / RAG + Tokens)** | **Built-in** | No | Basic |
| **Forensic Privacy & `%%EOF` Auditor** | **Built-in + JSON Export + Sanitizer** | No | Metadata strip only |
| **ISO 14289-1 (PDF/UA) Inspector** | **Built-in + JSON Export** | No | No |
| **Legal Bates Numbering & E-Sign** | **Built-in + PKCS#7 Inspector** | Partial | Yes |
| **Container Footprint & Hardening** | **~20 MB Non-Root Alpine Nginx (`read_only`)** | Alpine Nginx | JVM + LibreOffice (~1 GB+) |
| **UI Languages** | EN, AR (RTL), FR, DE, ES | Multi-lang | Multi-lang |

---

## 18 Included Client-Side Tools

- **Privacy, Forensics & Compliance:** Forensic PDF Privacy Auditor (JSON export) · ISO 14289-1 (PDF/UA) Accessibility Check · Deep Metadata & `%%EOF` Sanitizer · Live Zero-Upload CSP Self-Test
- **Redaction, Diff & AI / Legal:** True Pixel-Burn Visual PDF Redactor · Side-by-Side Visual & Text PDF Diff · PDF-to-Markdown (YAML Frontmatter + Token Estimator) · Legal Bates Numbering · E-Sign Pad & PKCS#7 Digital Signature Inspector
- **Core PDF Operations:** Merge PDFs · Split / Extract Ranges & Burst to ZIP · Visual Thumbnail Page Organizer (Reorder / Rotate / Delete) · Target-KB, Lossless & Raster Compression · Diagonal / Tiled Watermarks · Page Numbering
- **Convert & Extract:** Images (PNG/JPG/WebP) to PDF · PDF to PNG/JPG (1x–3x + ZIP) · Plain-Text Extractor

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
  ghcr.io/utilvo/utilvo-pdf:latest
```

Verify enforced zero-upload headers immediately:

```bash
curl -I http://localhost:8080
```

### Deployment Templates Included

- **Coolify:** [`deploy/coolify/utilvo-pdf.yaml`](deploy/coolify/utilvo-pdf.yaml)
- **Dokploy:** [`deploy/dokploy/`](deploy/dokploy/)
- **Unraid Community Applications:** [`deploy/unraid/utilvo-pdf.xml`](deploy/unraid/utilvo-pdf.xml)
- **Portainer:** [`deploy/portainer/template.json`](deploy/portainer/template.json)
- **Proxmox VE:** [`deploy/proxmox/utilvo-pdf.sh`](deploy/proxmox/utilvo-pdf.sh)
- **Kubernetes / Helm:** [`helm/utilvo-pdf/`](helm/utilvo-pdf/)

---

## Development & Automated Tests

```bash
npm install
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/pdf.worker.min.mjs
npm test
npm run build
```

## License

MIT License ([`LICENSE`](LICENSE)).
