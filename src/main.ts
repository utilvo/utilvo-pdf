import './styles.css';
import {
  addPageNumbersPdf,
  auditPdfPrivacy,
  auditPdfUa,
  compressPdf,
  downloadBlob,
  downloadPdfBytes,
  extractPdfText,
  formatBytes,
  imagesToPdf,
  mergePdfs,
  pdfToImages,
  rotateAndDeletePages,
  sanitizePdf,
  splitPdfBurstZip,
  splitPdfExtract,
  watermarkPdf,
  type PdfUaReport,
  type PrivacyAuditReport,
} from './pdf-engines';
import { PDFDocument } from 'pdf-lib';

type ToolId =
  | 'privacy-audit'
  | 'pdf-ua'
  | 'sanitize'
  | 'merge'
  | 'split'
  | 'organize'
  | 'compress'
  | 'watermark'
  | 'page-numbers'
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'extract-text'
  | 'verify-isolation';

interface ToolDef {
  id: ToolId;
  group: 'Privacy & Compliance' | 'Core PDF Operations' | 'Convert & Extract';
  label: string;
  badge?: string;
  desc: string;
}

const TOOLS: ToolDef[] = [
  {
    id: 'privacy-audit',
    group: 'Privacy & Compliance',
    label: 'Privacy & Forensic Auditor',
    badge: 'AUDIT',
    desc: 'Inspect raw PDF object streams for hidden /JavaScript triggers, incremental %%EOF edit history, XMP/Info metadata leaks, external URIs, and embedded attachments.',
  },
  {
    id: 'pdf-ua',
    group: 'Privacy & Compliance',
    label: 'PDF/UA Accessibility Check',
    badge: 'ISO',
    desc: 'Inspect ISO 14289-1 (PDF/UA-1) structure tree, /Marked flag, /Lang tag, DisplayDocTitle, bookmark outlines, and embedded font streams locally.',
  },
  {
    id: 'sanitize',
    group: 'Privacy & Compliance',
    label: 'Deep Metadata Sanitizer',
    desc: 'Rebuild a clean single-revision PDF stripping Author, Creator, Producer, XMP streams, incremental %%EOF history, and optional form flattening.',
  },
  {
    id: 'verify-isolation',
    group: 'Privacy & Compliance',
    label: 'Zero-Upload Self-Test',
    badge: 'IETF',
    desc: 'Verify live in your browser that this container enforces CSP connect-src "none" and draft-ayoub-http-client-only-processing-02.',
  },
  {
    id: 'merge',
    group: 'Core PDF Operations',
    label: 'Merge PDFs',
    desc: 'Combine multiple PDFs in browser memory while preserving vector text, bookmarks, and embedded fonts.',
  },
  {
    id: 'split',
    group: 'Core PDF Operations',
    label: 'Split & Extract Pages',
    desc: 'Extract specific page ranges (e.g. 1-3, 5, 8-10) into one PDF or burst every page into a local ZIP archive.',
  },
  {
    id: 'organize',
    group: 'Core PDF Operations',
    label: 'Rotate & Delete Pages',
    desc: 'Rotate individual pages in 90-degree increments or remove unwanted pages locally.',
  },
  {
    id: 'compress',
    group: 'Core PDF Operations',
    label: 'Compress & Optimize PDF',
    desc: 'Run lossless object-stream compaction or configurable DPI/JPEG raster recompression with exact before/after KB reporting.',
  },
  {
    id: 'watermark',
    group: 'Core PDF Operations',
    label: 'Add Watermark',
    desc: 'Stamp diagonal or tiled text watermarks across every page without server uploads.',
  },
  {
    id: 'page-numbers',
    group: 'Core PDF Operations',
    label: 'Add Page Numbers',
    desc: 'Add clean "Page X of Y" numbering to headers or footers.',
  },
  {
    id: 'images-to-pdf',
    group: 'Convert & Extract',
    label: 'Images to PDF',
    desc: 'Pack PNG, JPG, or WebP images into a Fit-Image, A4, or US Letter PDF.',
  },
  {
    id: 'pdf-to-images',
    group: 'Convert & Extract',
    label: 'PDF to PNG / JPG',
    desc: 'Render PDF pages locally using PDF.js canvas at 1x, 2x, or 3x scale and export PNG/JPG or ZIP.',
  },
  {
    id: 'extract-text',
    group: 'Convert & Extract',
    label: 'Extract Plain Text',
    desc: 'Extract selectable text page-by-page with word counts and .txt export.',
  },
];

let activeTool: ToolId = 'privacy-audit';
let selectedFiles: File[] = [];
let organizeOps: { index: number; rotation: number; keep: boolean }[] = [];
let statusMsg = '';
let privacyReport: PrivacyAuditReport | null = null;
let uaReport: PdfUaReport | null = null;
let extractedText = '';
let isolationResult = '';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function setTool(id: ToolId) {
  activeTool = id;
  selectedFiles = [];
  organizeOps = [];
  statusMsg = '';
  privacyReport = null;
  uaReport = null;
  extractedText = '';
  isolationResult = '';
  render();
}

function renderSidebar(): string {
  const groups: ToolDef['group'][] = ['Privacy & Compliance', 'Core PDF Operations', 'Convert & Extract'];
  return groups
    .map((g) => {
      const items = TOOLS.filter((t) => t.group === g)
        .map(
          (t) => `<button class="nav-btn ${t.id === activeTool ? 'active' : ''}" data-tool="${t.id}">
            <span>${esc(t.label)}</span>
            ${t.badge ? `<span class="pill-new">${t.badge}</span>` : ''}
          </button>`
        )
        .join('');
      return `<div class="nav-group">${esc(g)}</div>${items}`;
    })
    .join('');
}

function renderDropzone(accept: string, multiple: boolean): string {
  return `<div class="dropzone" id="dropzone">
    <div style="font-weight:700;margin-bottom:4px;">Drop ${multiple ? 'file(s)' : 'a file'} here or click to select</div>
    <div style="font-size:12.5px;color:var(--muted);">Processed 100% inside browser memory &middot; Zero network uploads</div>
    <input id="fileInput" type="file" accept="${accept}" ${multiple ? 'multiple' : ''} style="display:none;" />
  </div>`;
}

function renderSelectedFiles(): string {
  if (!selectedFiles.length) return '';
  return `<div class="file-list">
    ${selectedFiles
      .map(
        (f, i) => `<div class="file-row">
          <div><strong>${esc(f.name)}</strong> <span style="color:var(--muted);">(${formatBytes(f.size)})</span></div>
          <div style="display:flex;gap:6px;">
            ${selectedFiles.length > 1 && i > 0 ? `<button class="btn" data-move-up="${i}" title="Move up">&uarr;</button>` : ''}
            ${selectedFiles.length > 1 && i < selectedFiles.length - 1 ? `<button class="btn" data-move-down="${i}" title="Move down">&darr;</button>` : ''}
            <button class="btn" data-remove-file="${i}">Remove</button>
          </div>
        </div>`
      )
      .join('')}
  </div>`;
}

function renderToolBody(def: ToolDef): string {
  if (def.id === 'verify-isolation') {
    return `
      <div class="controls">
        <button class="btn btn-primary" id="runIsolationTest">Run Live CSP &amp; Zero-Upload Proof</button>
      </div>
      <div class="status-box">${
        isolationResult ||
        'Click the button above to trigger an intentional outbound fetch("https://example.com") probe and verify that Nginx enforces Client-Only-Processing: 1 and CSP connect-src "none".'
      }</div>`;
  }

  const accept = def.id === 'images-to-pdf' ? 'image/png,image/jpeg,image/webp' : 'application/pdf,.pdf';
  const multiple = def.id === 'merge' || def.id === 'images-to-pdf';
  let extra = '';

  if (def.id === 'privacy-audit') {
    extra = `<div class="controls">
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Inspect PDF Privacy</button>
      ${privacyReport ? `<button class="btn" id="quickSanitize">1-Click Deep Sanitize &amp; Download</button>` : ''}
    </div>`;
    if (privacyReport) {
      const scoreBadge =
        privacyReport.riskScore === 0 ? 'badge-ok' : privacyReport.riskScore < 30 ? 'badge-warn' : 'badge-danger';
      const metaEntries = Object.entries(privacyReport.metadata);
      extra += `
        <div class="report-grid">
          <div class="metric"><div class="label">Risk Score</div><div class="val"><span class="badge ${scoreBadge}">${privacyReport.riskScore}/100</span></div></div>
          <div class="metric"><div class="label">Pages</div><div class="val">${privacyReport.pageCount}</div></div>
          <div class="metric"><div class="label">%%EOF Revisions</div><div class="val">${privacyReport.eofRevisions}</div></div>
          <div class="metric"><div class="label">File Size</div><div class="val">${formatBytes(privacyReport.fileSizeBytes)}</div></div>
        </div>
        <table class="table">
          <thead><tr><th>Check</th><th>Status</th><th>Forensic Detail</th></tr></thead>
          <tbody>
            ${privacyReport.findings
              .map(
                (f) => `<tr>
                  <td><strong>${esc(f.category)}</strong></td>
                  <td><span class="badge ${f.severity === 'pass' ? 'badge-ok' : f.severity === 'warn' ? 'badge-warn' : 'badge-danger'}">${f.severity.toUpperCase()}</span></td>
                  <td>${esc(f.detail)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
        ${
          metaEntries.length
            ? `<h3 style="margin-top:18px;font-size:14px;">Extracted Metadata Fields</h3>
               <table class="table"><tbody>${metaEntries
                 .map(([k, v]) => `<tr><td style="width:160px;"><strong>${esc(k)}</strong></td><td style="font-family:var(--mono);font-size:12px;">${esc(v)}</td></tr>`)
                 .join('')}</tbody></table>`
            : ''
        }`;
    }
  } else if (def.id === 'pdf-ua') {
    extra = `<div class="controls">
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Run ISO 14289-1 (PDF/UA) Check</button>
    </div>`;
    if (uaReport) {
      extra += `
        <div class="report-grid">
          <div class="metric"><div class="label">Checks Passed</div><div class="val">${uaReport.passedCount}/${uaReport.totalChecks}</div></div>
          <div class="metric"><div class="label">Pages</div><div class="val">${uaReport.pageCount}</div></div>
        </div>
        <table class="table">
          <thead><tr><th>PDF/UA Criterion</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody>
            ${uaReport.checks
              .map(
                (c) => `<tr>
                  <td><strong>${esc(c.criterion)}</strong></td>
                  <td><span class="badge ${c.status === 'pass' ? 'badge-ok' : c.status === 'warn' ? 'badge-warn' : 'badge-danger'}">${c.status.toUpperCase()}</span></td>
                  <td>${esc(c.detail)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
    }
  } else if (def.id === 'sanitize') {
    extra = `<div class="controls">
      <label class="field">Flatten AcroForms
        <select id="optFlatten"><option value="true">Yes (Recommended)</option><option value="false">No</option></select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Sanitize &amp; Download Clean PDF</button>
    </div>`;
  } else if (def.id === 'merge') {
    extra = `<div class="controls">
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length >= 2 ? '' : 'disabled'}>Merge ${selectedFiles.length} PDF(s)</button>
    </div>`;
  } else if (def.id === 'split') {
    extra = `<div class="controls">
      <label class="field">Mode
        <select id="optSplitMode">
          <option value="extract">Extract Range to Single PDF</option>
          <option value="burst">Split Every Page to ZIP</option>
        </select>
      </label>
      <label class="field">Page Range (for Extract)
        <input id="optRange" type="text" value="1-3" placeholder="e.g. 1-3, 5, 8-10" />
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Run Split</button>
    </div>`;
  } else if (def.id === 'organize') {
    extra = organizeOps.length
      ? `<div class="page-cards">
          ${organizeOps
            .map(
              (op, idx) => `<div class="page-card ${op.keep ? '' : 'removed'}">
                <div style="font-weight:700;margin-bottom:6px;">Page ${op.index + 1}</div>
                <div style="font-size:11px;color:var(--muted);margin-bottom:8px;">Rot: ${op.rotation}&deg;</div>
                <div style="display:flex;gap:4px;justify-content:center;">
                  <button class="btn" style="padding:4px 8px;font-size:11px;" data-rot="${idx}">+90&deg;</button>
                  <button class="btn" style="padding:4px 8px;font-size:11px;" data-toggle="${idx}">${op.keep ? 'Del' : 'Keep'}</button>
                </div>
              </div>`
            )
            .join('')}
        </div>
        <div class="controls"><button class="btn btn-primary" id="runAction">Save Updated PDF</button></div>`
      : '';
  } else if (def.id === 'compress') {
    extra = `<div class="controls">
      <label class="field">Compression Mode
        <select id="optCompMode">
          <option value="lossless">Lossless Object-Stream Compaction</option>
          <option value="raster">Strong Raster Compression (Smaller File)</option>
        </select>
      </label>
      <label class="field">Raster Scale
        <select id="optCompScale">
          <option value="1.0">1.0x (Smallest / 72 DPI)</option>
          <option value="1.35" selected>1.35x (Balanced / ~100 DPI)</option>
          <option value="1.75">1.75x (Crisp / ~126 DPI)</option>
        </select>
      </label>
      <label class="field">JPEG Quality
        <select id="optCompQ">
          <option value="0.55">55% (Aggressive)</option>
          <option value="0.72" selected>72% (Balanced)</option>
          <option value="0.85">85% (High)</option>
        </select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Compress PDF</button>
    </div>`;
  } else if (def.id === 'watermark') {
    extra = `<div class="controls">
      <label class="field">Watermark Text
        <input id="optWmText" type="text" value="CONFIDENTIAL" />
      </label>
      <label class="field">Opacity
        <input id="optWmOpacity" type="number" step="0.05" min="0.05" max="0.9" value="0.22" />
      </label>
      <label class="field">Style
        <select id="optWmTiled"><option value="false">Center Diagonal</option><option value="true">Tiled Grid</option></select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Apply Watermark</button>
    </div>`;
  } else if (def.id === 'page-numbers') {
    extra = `<div class="controls">
      <label class="field">Position
        <select id="optNumPos">
          <option value="bottom-center">Bottom Center</option>
          <option value="bottom-right">Bottom Right</option>
          <option value="top-right">Top Right</option>
        </select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Add Page Numbers</button>
    </div>`;
  } else if (def.id === 'images-to-pdf') {
    extra = `<div class="controls">
      <label class="field">Page Size
        <select id="optPageSize">
          <option value="fit">Fit to Image</option>
          <option value="a4">A4 Portrait</option>
          <option value="letter">US Letter</option>
        </select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Convert to PDF</button>
    </div>`;
  } else if (def.id === 'pdf-to-images') {
    extra = `<div class="controls">
      <label class="field">Format
        <select id="optImgFmt"><option value="png">PNG (Lossless)</option><option value="jpeg">JPG (Compact)</option></select>
      </label>
      <label class="field">Resolution Scale
        <select id="optImgScale"><option value="1">1x</option><option value="2" selected>2x (Recommended)</option><option value="3">3x (High-DPI)</option></select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Render &amp; Download</button>
    </div>`;
  } else if (def.id === 'extract-text') {
    extra = `<div class="controls">
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Extract Text</button>
      ${extractedText ? `<button class="btn" id="downloadTxt">Download .txt</button>` : ''}
    </div>
    ${extractedText ? `<textarea class="text-output" readonly>${esc(extractedText)}</textarea>` : ''}`;
  }

  return `${renderDropzone(accept, multiple)}${renderSelectedFiles()}${extra}${
    statusMsg ? `<div class="status-box">${esc(statusMsg)}</div>` : ''
  }`;
}

function render() {
  const def = TOOLS.find((t) => t.id === activeTool)!;
  const app = document.getElementById('app')!;
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <img src="./favicon.svg" width="26" height="26" alt="Utilvo Local PDF" />
          <span>Utilvo Local PDF</span>
          <span class="brand-badge">Client-Only-Processing: 1</span>
        </div>
        <div style="font-size:12.5px;color:var(--muted);">
          Air-gapped self-hosted PDF &amp; privacy suite &middot; Zero uploads
        </div>
      </div>
    </header>
    <main class="shell">
      <aside class="sidebar">${renderSidebar()}</aside>
      <section class="panel">
        <h1>${esc(def.label)}</h1>
        <p class="subtitle">${esc(def.desc)}</p>
        ${renderToolBody(def)}
      </section>
    </main>
    <footer class="footer">
      <div>Utilvo Local PDF (AGPL-3.0) &middot; Runs 100% in browser memory with zero telemetry.</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;">
        <a href="https://utilvo.com/pdf-tools" target="_blank" rel="noopener">Utilvo Web Suite</a>
        <a href="https://utilvo.com/research/browser-vs-server-pdf-audit" target="_blank" rel="noopener">Privacy Audit Docs</a>
        <a href="https://datatracker.ietf.org/doc/draft-ayoub-http-client-only-processing/" target="_blank" rel="noopener">IETF Draft</a>
        <a href="https://github.com/utilvo/utilvo-pdf" target="_blank" rel="noopener">GitHub</a>
      </div>
    </footer>
  `;
  bindEvents();
}

async function handleFilesAdded(files: FileList | File[]) {
  const arr = Array.from(files);
  if (!arr.length) return;
  const multi = activeTool === 'merge' || activeTool === 'images-to-pdf';
  selectedFiles = multi ? [...selectedFiles, ...arr] : [arr[0]];
  statusMsg = '';
  privacyReport = null;
  uaReport = null;
  extractedText = '';

  if (activeTool === 'organize') {
    const doc = await PDFDocument.load(await selectedFiles[0].arrayBuffer(), { ignoreEncryption: true });
    organizeOps = doc.getPageIndices().map((index) => ({ index, rotation: 0, keep: true }));
  }
  render();
}

function bindEvents() {
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool as ToolId));
  });

  const dz = document.getElementById('dropzone');
  const fi = document.getElementById('fileInput') as HTMLInputElement | null;
  if (dz && fi) {
    dz.addEventListener('click', () => fi.click());
    fi.addEventListener('change', () => fi.files && handleFilesAdded(fi.files));
    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('drag');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('drag');
      if (e.dataTransfer?.files) handleFilesAdded(e.dataTransfer.files);
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-remove-file]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedFiles.splice(Number(b.dataset.removeFile), 1);
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-move-up]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.moveUp);
      [selectedFiles[i - 1], selectedFiles[i]] = [selectedFiles[i], selectedFiles[i - 1]];
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-move-down]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.moveDown);
      [selectedFiles[i + 1], selectedFiles[i]] = [selectedFiles[i], selectedFiles[i + 1]];
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-rot]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.rot);
      organizeOps[i].rotation = (organizeOps[i].rotation + 90) % 360;
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.toggle);
      organizeOps[i].keep = !organizeOps[i].keep;
      render();
    });
  });

  document.getElementById('quickSanitize')?.addEventListener('click', async () => {
    if (!selectedFiles[0]) return;
    const before = selectedFiles[0].size;
    const out = await sanitizePdf(selectedFiles[0], true);
    downloadPdfBytes(out, `sanitized-${selectedFiles[0].name}`);
    statusMsg = `Sanitized PDF downloaded (${formatBytes(before)} -> ${formatBytes(out.byteLength)}). Metadata, XMP, and incremental %%EOF history stripped.`;
    render();
  });

  document.getElementById('downloadTxt')?.addEventListener('click', () => {
    const base = (selectedFiles[0]?.name || 'document').replace(/\.pdf$/i, '');
    downloadBlob(new Blob([extractedText], { type: 'text/plain;charset=utf-8' }), `${base}.txt`);
  });

  document.getElementById('runIsolationTest')?.addEventListener('click', async () => {
    const lines: string[] = [];
    let cspBlocked = false;
    try {
      await fetch('https://example.com/', { mode: 'no-cors' });
      lines.push('[WARN] Outbound fetch to https://example.com was NOT blocked (dev server mode without Nginx CSP).');
    } catch (err) {
      cspBlocked = true;
      lines.push(`[PASS] Outbound fetch("https://example.com") BLOCKED by browser CSP connect-src 'none' (${String(err)}).`);
    }

    lines.push(`[INFO] crossOriginIsolated (COOP/COEP): ${String(window.crossOriginIsolated)}`);
    lines.push(`[INFO] Navigator Online Status: ${navigator.onLine ? 'Online (still isolated by CSP)' : 'Offline (100% air-gapped)'}`);
    lines.push(
      cspBlocked
        ? '[VERDICT] PASS — Zero-exfiltration isolation enforced by the container HTTP headers.'
        : '[VERDICT] INFO — Deploy via Docker/Nginx image to activate enforced CSP connect-src "none" and Client-Only-Processing: 1 headers.'
    );
    isolationResult = lines.join('\n');
    render();
  });

  document.getElementById('runAction')?.addEventListener('click', async () => {
    try {
      statusMsg = 'Processing locally in browser memory...';
      render();

      if (activeTool === 'privacy-audit') {
        privacyReport = await auditPdfPrivacy(selectedFiles[0]);
        statusMsg = `Completed forensic scan of ${privacyReport.fileName} (${privacyReport.pageCount} pages).`;
      } else if (activeTool === 'pdf-ua') {
        uaReport = await auditPdfUa(selectedFiles[0]);
        statusMsg = `Completed ISO 14289-1 (PDF/UA) inspection: ${uaReport.passedCount}/${uaReport.totalChecks} checks passed.`;
      } else if (activeTool === 'sanitize') {
        const flatten = (document.getElementById('optFlatten') as HTMLSelectElement)?.value === 'true';
        const out = await sanitizePdf(selectedFiles[0], flatten);
        downloadPdfBytes(out, `sanitized-${selectedFiles[0].name}`);
        statusMsg = `Done! ${formatBytes(selectedFiles[0].size)} -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'merge') {
        const out = await mergePdfs(selectedFiles);
        downloadPdfBytes(out, 'merged-utilvo.pdf');
        statusMsg = `Merged ${selectedFiles.length} PDFs -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'split') {
        const mode = (document.getElementById('optSplitMode') as HTMLSelectElement)?.value;
        const range = (document.getElementById('optRange') as HTMLInputElement)?.value || '1';
        if (mode === 'burst') {
          const zip = await splitPdfBurstZip(selectedFiles[0]);
          downloadBlob(zip, `${selectedFiles[0].name.replace(/\.pdf$/i, '')}-pages.zip`);
          statusMsg = 'Exported every page as an individual PDF inside ZIP.';
        } else {
          const out = await splitPdfExtract(selectedFiles[0], range);
          downloadPdfBytes(out, `extracted-${selectedFiles[0].name}`);
          statusMsg = `Extracted range (${range}) -> ${formatBytes(out.byteLength)}.`;
        }
      } else if (activeTool === 'organize') {
        const out = await rotateAndDeletePages(selectedFiles[0], organizeOps);
        downloadPdfBytes(out, `organized-${selectedFiles[0].name}`);
        statusMsg = `Saved updated PDF (${formatBytes(out.byteLength)}).`;
      } else if (activeTool === 'compress') {
        const mode = (document.getElementById('optCompMode') as HTMLSelectElement)?.value as 'lossless' | 'raster';
        const scale = parseFloat((document.getElementById('optCompScale') as HTMLSelectElement)?.value || '1.35');
        const q = parseFloat((document.getElementById('optCompQ') as HTMLSelectElement)?.value || '0.72');
        const before = selectedFiles[0].size;
        const out = await compressPdf(selectedFiles[0], mode, scale, q);
        const pct = before > 0 ? (((before - out.byteLength) / before) * 100).toFixed(1) : '0.0';
        downloadPdfBytes(out, `compressed-${selectedFiles[0].name}`);
        statusMsg = `Compressed (${mode}): ${formatBytes(before)} -> ${formatBytes(out.byteLength)} (${pct}% change).`;
      } else if (activeTool === 'watermark') {
        const text = (document.getElementById('optWmText') as HTMLInputElement)?.value || 'CONFIDENTIAL';
        const opacity = parseFloat((document.getElementById('optWmOpacity') as HTMLInputElement)?.value || '0.22');
        const tiled = (document.getElementById('optWmTiled') as HTMLSelectElement)?.value === 'true';
        const out = await watermarkPdf(selectedFiles[0], text, opacity, 42, tiled);
        downloadPdfBytes(out, `watermarked-${selectedFiles[0].name}`);
        statusMsg = `Applied watermark -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'page-numbers') {
        const pos = (document.getElementById('optNumPos') as HTMLSelectElement)?.value as
          | 'bottom-center'
          | 'bottom-right'
          | 'top-right';
        const out = await addPageNumbersPdf(selectedFiles[0], pos);
        downloadPdfBytes(out, `numbered-${selectedFiles[0].name}`);
        statusMsg = `Added page numbers -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'images-to-pdf') {
        const ps = (document.getElementById('optPageSize') as HTMLSelectElement)?.value as 'fit' | 'a4' | 'letter';
        const out = await imagesToPdf(selectedFiles, ps);
        downloadPdfBytes(out, 'images-utilvo.pdf');
        statusMsg = `Packed ${selectedFiles.length} image(s) -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'pdf-to-images') {
        const fmt = (document.getElementById('optImgFmt') as HTMLSelectElement)?.value as 'png' | 'jpeg';
        const sc = parseFloat((document.getElementById('optImgScale') as HTMLSelectElement)?.value || '2');
        const res = await pdfToImages(selectedFiles[0], fmt, sc);
        downloadBlob(res.blob, res.filename);
        statusMsg = `Rendered ${res.count} page(s) to ${fmt.toUpperCase()} (${formatBytes(res.blob.size)}).`;
      } else if (activeTool === 'extract-text') {
        const res = await extractPdfText(selectedFiles[0]);
        extractedText = res.text;
        statusMsg = `Extracted ${res.words.toLocaleString()} words across ${res.pages} page(s).`;
      }
    } catch (err) {
      statusMsg = `Error: ${err instanceof Error ? err.message : String(err)}`;
    }
    render();
  });
}

render();
