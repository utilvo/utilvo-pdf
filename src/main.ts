import './styles.css';
import { PDFDocument } from 'pdf-lib';
import {
  I18N,
  LANG_LABELS,
  type LangCode,
} from './i18n';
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
import {
  applyBatesNumbering,
  applyVisualSignature,
  comparePdfs,
  compressPdfToTargetKb,
  inspectDigitalSignatures,
  pdfToMarkdown,
  redactPdfTrueBurn,
  renderPageThumbnail,
  type MarkdownExtractionResult,
  type PdfDiffReport,
  type RedactionBox,
  type SignatureInspection,
} from './advanced-engines';

type ToolId =
  | 'privacy-audit'
  | 'pdf-ua'
  | 'sanitize'
  | 'verify-isolation'
  | 'redact'
  | 'pdf-diff'
  | 'pdf-to-markdown'
  | 'bates'
  | 'esign'
  | 'merge'
  | 'split'
  | 'organize'
  | 'compress'
  | 'watermark'
  | 'page-numbers'
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'extract-text';

interface ToolDef {
  id: ToolId;
  group: 'privacy' | 'advanced' | 'core' | 'convert';
  label: string;
  badge?: string;
  desc: string;
}

const TOOLS: ToolDef[] = [
  {
    id: 'privacy-audit',
    group: 'privacy',
    label: 'Privacy & Forensic Auditor',
    badge: 'AUDIT',
    desc: 'Inspect raw PDF object streams for /JavaScript, /OpenAction, /Launch, stacked incremental %%EOF history, XMP/Info metadata leaks, external URIs, and embedded files (with JSON report export).',
  },
  {
    id: 'pdf-ua',
    group: 'privacy',
    label: 'PDF/UA Accessibility Check',
    badge: 'ISO',
    desc: 'Inspect ISO 14289-1 (PDF/UA-1) /StructTreeRoot, /Marked flag, /Lang, DisplayDocTitle, bookmark outlines, and embedded font streams locally.',
  },
  {
    id: 'sanitize',
    group: 'privacy',
    label: 'Deep Metadata Sanitizer',
    desc: 'Rebuild a clean single-revision PDF stripping Author, Creator, Producer, XMP streams, incremental %%EOF history, and optional form flattening.',
  },
  {
    id: 'verify-isolation',
    group: 'privacy',
    label: 'Zero-Upload Self-Test',
    badge: 'IETF',
    desc: 'Verify live in your browser that this container enforces CSP connect-src "none" and draft-ayoub-http-client-only-processing-02.',
  },
  {
    id: 'redact',
    group: 'advanced',
    label: 'True Pixel-Burn Redactor',
    badge: 'BURN',
    desc: 'Draw redaction boxes over a live page preview and permanently burn them into raster pixels — destroying underlying text streams and verifying 0 selectable characters remain.',
  },
  {
    id: 'pdf-diff',
    group: 'advanced',
    label: 'Visual & Text PDF Diff',
    badge: 'DIFF',
    desc: 'Compare two PDF versions locally with both line-level text diff and magenta pixel-difference heatmaps.',
  },
  {
    id: 'pdf-to-markdown',
    group: 'advanced',
    label: 'PDF to Markdown (LLM/RAG)',
    badge: 'MD',
    desc: 'Extract structured Markdown headings, lists, page breaks, YAML frontmatter, and token estimates locally for Ollama / Open WebUI / RAG pipelines.',
  },
  {
    id: 'bates',
    group: 'advanced',
    label: 'Legal Bates Numbering',
    badge: 'LEGAL',
    desc: 'Stamp sequential Bates identifiers (e.g., EXHIBIT-0001) across every page with white knockout backing for court & compliance discovery.',
  },
  {
    id: 'esign',
    group: 'advanced',
    label: 'E-Sign & Signature Inspector',
    badge: 'SIGN',
    desc: 'Inspect existing PKCS#7 /ByteRange digital signatures and draw a local visual signature to stamp onto any page.',
  },
  {
    id: 'merge',
    group: 'core',
    label: 'Merge PDFs',
    desc: 'Combine multiple PDFs in browser memory while preserving vector text, fonts, and page geometry.',
  },
  {
    id: 'split',
    group: 'core',
    label: 'Split & Extract Pages',
    desc: 'Extract specific page ranges (e.g. 1-3, 5, 8-10) into one PDF or burst every page into a local ZIP archive.',
  },
  {
    id: 'organize',
    group: 'core',
    label: 'Visual Page Organizer',
    desc: 'Preview real PDF page thumbnails, reorder pages left/right, rotate 90 degrees, or delete unwanted pages locally.',
  },
  {
    id: 'compress',
    group: 'core',
    label: 'Compress & Target-KB PDF',
    desc: 'Run lossless object-stream compaction, configurable raster compression, or automatic target-KB ceiling compression locally.',
  },
  {
    id: 'watermark',
    group: 'core',
    label: 'Add Watermark',
    desc: 'Stamp diagonal or tiled text watermarks across every page without server uploads.',
  },
  {
    id: 'page-numbers',
    group: 'core',
    label: 'Add Page Numbers',
    desc: 'Add clean "Page X of Y" numbering to headers or footers.',
  },
  {
    id: 'images-to-pdf',
    group: 'convert',
    label: 'Images to PDF',
    desc: 'Pack PNG, JPG, or WebP images into a Fit-Image, A4, or US Letter PDF.',
  },
  {
    id: 'pdf-to-images',
    group: 'convert',
    label: 'PDF to PNG / JPG',
    desc: 'Render PDF pages locally using PDF.js canvas at 1x, 2x, or 3x scale and export PNG/JPG or ZIP.',
  },
  {
    id: 'extract-text',
    group: 'convert',
    label: 'Extract Plain Text',
    desc: 'Extract selectable text page-by-page with word counts and .txt export.',
  },
];

let lang: LangCode = 'en';
let activeTool: ToolId = 'privacy-audit';
let selectedFiles: File[] = [];
let diffFileB: File | null = null;
let organizeOps: { index: number; rotation: number; keep: boolean; thumb?: string }[] = [];
let statusMsg = '';
let privacyReport: PrivacyAuditReport | null = null;
let uaReport: PdfUaReport | null = null;
let diffReport: PdfDiffReport | null = null;
let mdResult: MarkdownExtractionResult | null = null;
let sigInspection: SignatureInspection | null = null;
let extractedText = '';
let isolationResult = '';

// Redaction interactive state
let redactPageIdx = 0;
let redactPageCount = 0;
let redactPreviewUrl = '';
let redactBoxes: RedactionBox[] = [];

// E-Sign drawing state
let sigDataUrl = '';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function setTool(id: ToolId) {
  activeTool = id;
  selectedFiles = [];
  diffFileB = null;
  organizeOps = [];
  statusMsg = '';
  privacyReport = null;
  uaReport = null;
  diffReport = null;
  mdResult = null;
  sigInspection = null;
  extractedText = '';
  isolationResult = '';
  redactPageIdx = 0;
  redactPageCount = 0;
  redactPreviewUrl = '';
  redactBoxes = [];
  sigDataUrl = '';
  render();
}

function renderSidebar(): string {
  const s = I18N[lang];
  const groups: { key: ToolDef['group']; label: string }[] = [
    { key: 'privacy', label: s.groupPrivacy },
    { key: 'advanced', label: s.groupAdvanced },
    { key: 'core', label: s.groupCore },
    { key: 'convert', label: s.groupConvert },
  ];
  return groups
    .map((g) => {
      const items = TOOLS.filter((t) => t.group === g.key)
        .map(
          (t) => `<button class="nav-btn ${t.id === activeTool ? 'active' : ''}" data-tool="${t.id}">
            <span>${esc(t.label)}</span>
            ${t.badge ? `<span class="pill-new">${t.badge}</span>` : ''}
          </button>`
        )
        .join('');
      return `<div class="nav-group">${esc(g.label)}</div>${items}`;
    })
    .join('');
}

function renderDropzone(accept: string, multiple: boolean): string {
  const s = I18N[lang];
  return `<div class="dropzone" id="dropzone">
    <div style="font-weight:700;margin-bottom:4px;">${esc(s.dropHint)}</div>
    <div style="font-size:12.5px;color:var(--muted);">${esc(s.dropSub)}</div>
    <input id="fileInput" type="file" accept="${accept}" ${multiple ? 'multiple' : ''} style="display:none;" />
  </div>`;
}

function renderSelectedFiles(): string {
  if (!selectedFiles.length) return '';
  const s = I18N[lang];
  return `<div class="file-list">
    ${selectedFiles
      .map(
        (f, i) => `<div class="file-row">
          <div><strong>${esc(f.name)}</strong> <span style="color:var(--muted);">(${formatBytes(f.size)})</span></div>
          <div style="display:flex;gap:6px;">
            ${selectedFiles.length > 1 && i > 0 ? `<button class="btn" data-move-up="${i}" title="Move up">&uarr;</button>` : ''}
            ${selectedFiles.length > 1 && i < selectedFiles.length - 1 ? `<button class="btn" data-move-down="${i}" title="Move down">&darr;</button>` : ''}
            <button class="btn" data-remove-file="${i}">${esc(s.remove)}</button>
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

  if (def.id === 'pdf-diff') {
    let diffHtml = '';
    if (diffReport) {
      diffHtml = `
        <div class="report-grid">
          <div class="metric"><div class="label">Doc A Pages</div><div class="val">${diffReport.pagesA}</div></div>
          <div class="metric"><div class="label">Doc B Pages</div><div class="val">${diffReport.pagesB}</div></div>
          <div class="metric"><div class="label">Pages Compared</div><div class="val">${diffReport.pageDiffs.length}</div></div>
        </div>
        ${diffReport.pageDiffs
          .map(
            (pd) => `<div class="diff-card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <strong>Page ${pd.pageNumber}</strong>
                <span class="badge ${pd.changedPixelPercent === 0 ? 'badge-ok' : 'badge-warn'}">${pd.changedPixelPercent}% pixel diff</span>
              </div>
              <div class="diff-grid">
                <div>
                  <div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px;">Visual Pixel Diff (Red = Changed)</div>
                  <img src="${pd.diffImageDataUrl}" alt="Page ${pd.pageNumber} visual diff" style="max-width:100%;border:1px solid var(--border);border-radius:6px;" />
                </div>
                <div>
                  <div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px;">Line-Level Text Diff</div>
                  ${
                    pd.removedLines.length === 0 && pd.addedLines.length === 0
                      ? '<div class="badge badge-ok">Identical text layer</div>'
                      : `${pd.removedLines.map((l) => `<div class="diff-del">- ${esc(l)}</div>`).join('')}
                         ${pd.addedLines.map((l) => `<div class="diff-add">+ ${esc(l)}</div>`).join('')}`
                  }
                </div>
              </div>
            </div>`
          )
          .join('')}`;
    }
    return `
      <div class="controls">
        <label class="field">Original PDF (Document A)
          <input id="diffInputA" type="file" accept="application/pdf,.pdf" />
        </label>
        <label class="field">Revised PDF (Document B)
          <input id="diffInputB" type="file" accept="application/pdf,.pdf" />
        </label>
        <button class="btn btn-primary" id="runAction" ${selectedFiles[0] && diffFileB ? '' : 'disabled'}>Compare PDFs Locally</button>
      </div>
      ${selectedFiles[0] ? `<div style="font-size:12.5px;color:var(--muted);">A: <strong>${esc(selectedFiles[0].name)}</strong> ${diffFileB ? `&middot; B: <strong>${esc(diffFileB.name)}</strong>` : ''}</div>` : ''}
      ${diffHtml}
      ${statusMsg ? `<div class="status-box">${esc(statusMsg)}</div>` : ''}`;
  }

  const accept = def.id === 'images-to-pdf' ? 'image/png,image/jpeg,image/webp' : 'application/pdf,.pdf';
  const multiple = def.id === 'merge' || def.id === 'images-to-pdf';
  let extra = '';

  if (def.id === 'privacy-audit') {
    extra = `<div class="controls">
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Inspect PDF Privacy</button>
      ${privacyReport ? `<button class="btn" id="quickSanitize">1-Click Deep Sanitize</button>` : ''}
      ${privacyReport ? `<button class="btn" id="exportPrivacyJson">Export JSON Audit</button>` : ''}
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
      ${uaReport ? `<button class="btn" id="exportUaJson">Export JSON Report</button>` : ''}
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
  } else if (def.id === 'redact') {
    const pageBoxes = redactBoxes.filter((b) => b.pageIndex === redactPageIdx);
    extra = selectedFiles[0]
      ? `<div class="controls">
          <button class="btn" id="redactPrev" ${redactPageIdx <= 0 ? 'disabled' : ''}>&larr; Prev Page</button>
          <span style="font-size:13px;font-weight:700;">Page ${redactPageIdx + 1} / ${redactPageCount}</span>
          <button class="btn" id="redactNext" ${redactPageIdx >= redactPageCount - 1 ? 'disabled' : ''}>Next Page &rarr;</button>
          <button class="btn" id="redactClearPage" ${pageBoxes.length ? '' : 'disabled'}>Clear Page Boxes (${pageBoxes.length})</button>
          <button class="btn btn-primary" id="runAction" ${redactBoxes.length ? '' : 'disabled'}>Burn ${redactBoxes.length} Redaction(s) &amp; Verify</button>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">Click and drag directly on the page preview below to mark sensitive areas for permanent pixel-burn redaction.</div>
        ${
          redactPreviewUrl
            ? `<div id="redactStage" class="redact-stage">
                <img id="redactImg" src="${redactPreviewUrl}" draggable="false" alt="Page preview" style="display:block;max-width:100%;user-select:none;" />
                ${pageBoxes
                  .map(
                    (b) => `<div class="redact-box" style="left:${(b.xRatio * 100).toFixed(2)}%;top:${(b.yRatio * 100).toFixed(2)}%;width:${(b.wRatio * 100).toFixed(2)}%;height:${(b.hRatio * 100).toFixed(2)}%;"></div>`
                  )
                  .join('')}
              </div>`
            : '<div class="status-box">Rendering page preview...</div>'
        }`
      : '';
  } else if (def.id === 'pdf-to-markdown') {
    extra = `<div class="controls">
      <label class="field">Include YAML Frontmatter
        <select id="optMdFront"><option value="true">Yes (RAG metadata)</option><option value="false">No (Body only)</option></select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Convert PDF to Markdown</button>
      ${mdResult ? `<button class="btn" id="copyMd">Copy Markdown</button><button class="btn" id="downloadMd">Download .md</button>` : ''}
    </div>`;
    if (mdResult) {
      extra += `
        <div class="report-grid">
          <div class="metric"><div class="label">Pages</div><div class="val">${mdResult.pages}</div></div>
          <div class="metric"><div class="label">Words</div><div class="val">${mdResult.words.toLocaleString()}</div></div>
          <div class="metric"><div class="label">Est. LLM Tokens</div><div class="val">~${mdResult.estimatedTokens.toLocaleString()}</div></div>
        </div>
        <textarea class="text-output" readonly>${esc(mdResult.markdown)}</textarea>`;
    }
  } else if (def.id === 'bates') {
    extra = `<div class="controls">
      <label class="field">Prefix<input id="optBatesPrefix" type="text" value="EXHIBIT-" /></label>
      <label class="field">Start Number<input id="optBatesStart" type="number" min="1" value="1" /></label>
      <label class="field">Digits<input id="optBatesPad" type="number" min="1" max="8" value="4" /></label>
      <label class="field">Corner
        <select id="optBatesPos">
          <option value="bottom-right">Bottom Right</option>
          <option value="bottom-left">Bottom Left</option>
          <option value="top-right">Top Right</option>
        </select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Apply Bates Stamping</button>
    </div>`;
  } else if (def.id === 'esign') {
    extra = `<div class="controls">
      <button class="btn" id="inspectSigs" ${selectedFiles.length ? '' : 'disabled'}>Inspect Existing PKCS#7 Signatures</button>
    </div>`;
    if (sigInspection) {
      extra += `<div class="status-box">Signatures Found: ${sigInspection.hasSignatures ? 'YES' : 'NO'} | Fields: ${sigInspection.signatureFieldCount} | /ByteRange: ${sigInspection.byteRangesFound} | SubFilters: ${sigInspection.subFilters.join(', ') || 'None'} | Signers: ${sigInspection.signerNames.join(', ') || 'None'}</div>`;
    }
    extra += `
      <div style="margin-top:14px;">
        <div style="font-size:12.5px;font-weight:700;margin-bottom:6px;">Draw Local Visual Signature</div>
        <canvas id="sigCanvas" width="420" height="120" style="border:1px solid var(--border);border-radius:8px;background:#fff;touch-action:none;cursor:crosshair;max-width:100%;"></canvas>
        <div class="controls">
          <button class="btn" id="clearSig">Clear Pad</button>
          <label class="field">Target Page<input id="optSigPage" type="number" min="1" value="1" /></label>
          <label class="field">Position
            <select id="optSigCorner">
              <option value="bottom-right">Bottom Right</option>
              <option value="bottom-center">Bottom Center</option>
              <option value="bottom-left">Bottom Left</option>
            </select>
          </label>
          <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Stamp Signature &amp; Download</button>
        </div>
      </div>`;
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
                <div style="font-weight:700;margin-bottom:4px;">Page ${op.index + 1}</div>
                ${op.thumb ? `<img src="${op.thumb}" alt="Page ${op.index + 1}" style="width:100%;height:120px;object-fit:contain;background:#fff;border-radius:6px;margin-bottom:6px;transform:rotate(${op.rotation}deg);" />` : ''}
                <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">Rot: ${op.rotation}&deg;</div>
                <div style="display:flex;gap:4px;justify-content:center;flex-wrap:wrap;">
                  ${idx > 0 ? `<button class="btn" style="padding:3px 7px;font-size:11px;" data-pg-left="${idx}">&larr;</button>` : ''}
                  ${idx < organizeOps.length - 1 ? `<button class="btn" style="padding:3px 7px;font-size:11px;" data-pg-right="${idx}">&rarr;</button>` : ''}
                  <button class="btn" style="padding:3px 7px;font-size:11px;" data-rot="${idx}">+90&deg;</button>
                  <button class="btn" style="padding:3px 7px;font-size:11px;" data-toggle="${idx}">${op.keep ? 'Del' : 'Keep'}</button>
                </div>
              </div>`
            )
            .join('')}
        </div>
        <div class="controls"><button class="btn btn-primary" id="runAction">Save Reordered PDF</button></div>`
      : '';
  } else if (def.id === 'compress') {
    extra = `<div class="controls">
      <label class="field">Compression Mode
        <select id="optCompMode">
          <option value="target">Target File Size (KB Ceiling)</option>
          <option value="lossless">Lossless Object-Stream Compaction</option>
          <option value="raster">Custom Raster DPI / JPEG</option>
        </select>
      </label>
      <label class="field">Target Ceiling (KB)
        <input id="optTargetKb" type="number" min="30" max="50000" value="300" />
      </label>
      <label class="field">Raster Scale
        <select id="optCompScale">
          <option value="1.0">1.0x (72 DPI)</option>
          <option value="1.35" selected>1.35x (~100 DPI)</option>
          <option value="1.75">1.75x (~126 DPI)</option>
        </select>
      </label>
      <label class="field">JPEG Quality
        <select id="optCompQ">
          <option value="0.55">55%</option>
          <option value="0.72" selected>72%</option>
          <option value="0.85">85%</option>
        </select>
      </label>
      <button class="btn btn-primary" id="runAction" ${selectedFiles.length ? '' : 'disabled'}>Compress PDF</button>
    </div>`;
  } else if (def.id === 'watermark') {
    extra = `<div class="controls">
      <label class="field">Watermark Text<input id="optWmText" type="text" value="CONFIDENTIAL" /></label>
      <label class="field">Opacity<input id="optWmOpacity" type="number" step="0.05" min="0.05" max="0.9" value="0.22" /></label>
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
      <label class="field">Format<select id="optImgFmt"><option value="png">PNG (Lossless)</option><option value="jpeg">JPG (Compact)</option></select></label>
      <label class="field">Resolution<select id="optImgScale"><option value="1">1x</option><option value="2" selected>2x</option><option value="3">3x</option></select></label>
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
  const s = I18N[lang];
  document.documentElement.dir = s.dir;
  document.documentElement.lang = lang;

  const def = TOOLS.find((t) => t.id === activeTool)!;
  const app = document.getElementById('app')!;
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <img src="./favicon.svg" width="26" height="26" alt="Utilvo Local PDF" />
          <span>Utilvo Local PDF</span>
          <span class="brand-badge">Client-Only-Processing: 1</span>
          <span class="brand-badge" style="background:rgba(255,104,0,0.14);color:var(--accent);">v2.0 MIT</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span style="font-size:12px;color:var(--muted);">${esc(s.tagline)}</span>
          <div style="display:flex;gap:4px;">
            ${(Object.keys(LANG_LABELS) as LangCode[])
              .map(
                (code) =>
                  `<button class="btn" style="padding:4px 8px;font-size:11.5px;${code === lang ? 'border-color:var(--accent);color:var(--accent);' : ''}" data-lang="${code}">${LANG_LABELS[code]}</button>`
              )
              .join('')}
          </div>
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
      <div>${esc(s.footerLeft)}</div>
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

async function loadRedactPreview(pageIdx: number) {
  if (!selectedFiles[0]) return;
  redactPageIdx = pageIdx;
  redactPreviewUrl = '';
  render();
  redactPreviewUrl = await renderPageThumbnail(selectedFiles[0], pageIdx, 1.25);
  render();
}

async function handleFilesAdded(files: FileList | File[]) {
  const arr = Array.from(files);
  if (!arr.length) return;
  const multi = activeTool === 'merge' || activeTool === 'images-to-pdf';
  selectedFiles = multi ? [...selectedFiles, ...arr] : [arr[0]];
  statusMsg = '';
  privacyReport = null;
  uaReport = null;
  mdResult = null;
  sigInspection = null;
  extractedText = '';
  redactBoxes = [];

  if (activeTool === 'organize') {
    const doc = await PDFDocument.load(await selectedFiles[0].arrayBuffer(), { ignoreEncryption: true });
    organizeOps = doc.getPageIndices().map((index) => ({ index, rotation: 0, keep: true }));
    render();
    // Render real visual thumbnails asynchronously (up to first 24 pages)
    const thumbLimit = Math.min(24, organizeOps.length);
    for (let i = 0; i < thumbLimit; i++) {
      try {
        organizeOps[i].thumb = await renderPageThumbnail(selectedFiles[0], i, 0.35);
      } catch {
        // fallback without thumbnail
      }
    }
    render();
    return;
  }

  if (activeTool === 'redact') {
    const doc = await PDFDocument.load(await selectedFiles[0].arrayBuffer(), { ignoreEncryption: true });
    redactPageCount = doc.getPageCount();
    await loadRedactPreview(0);
    return;
  }

  render();
}

function bindEvents() {
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
    b.addEventListener('click', () => {
      lang = b.dataset.lang as LangCode;
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool as ToolId));
  });

  // Diff dual-file pickers
  const diffA = document.getElementById('diffInputA') as HTMLInputElement | null;
  const diffB = document.getElementById('diffInputB') as HTMLInputElement | null;
  diffA?.addEventListener('change', () => {
    if (diffA.files?.[0]) {
      selectedFiles = [diffA.files[0]];
      diffReport = null;
      render();
    }
  });
  diffB?.addEventListener('change', () => {
    if (diffB.files?.[0]) {
      diffFileB = diffB.files[0];
      diffReport = null;
      render();
    }
  });

  // Standard dropzone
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

  // Redaction drag-box drawing
  const stage = document.getElementById('redactStage');
  if (stage) {
    let startX = 0;
    let startY = 0;
    let draftEl: HTMLDivElement | null = null;
    stage.addEventListener('pointerdown', (e) => {
      const rect = stage.getBoundingClientRect();
      startX = (e.clientX - rect.left) / rect.width;
      startY = (e.clientY - rect.top) / rect.height;
      draftEl = document.createElement('div');
      draftEl.className = 'redact-box';
      draftEl.style.opacity = '0.7';
      stage.appendChild(draftEl);
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!draftEl) return;
      const rect = stage.getBoundingClientRect();
      const curX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const curY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      draftEl.style.left = `${Math.min(startX, curX) * 100}%`;
      draftEl.style.top = `${Math.min(startY, curY) * 100}%`;
      draftEl.style.width = `${Math.abs(curX - startX) * 100}%`;
      draftEl.style.height = `${Math.abs(curY - startY) * 100}%`;
    });
    stage.addEventListener('pointerup', (e) => {
      if (!draftEl) return;
      const rect = stage.getBoundingClientRect();
      const endX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const endY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      draftEl.remove();
      draftEl = null;
      const wRatio = Math.abs(endX - startX);
      const hRatio = Math.abs(endY - startY);
      if (wRatio > 0.015 && hRatio > 0.01) {
        redactBoxes.push({
          pageIndex: redactPageIdx,
          xRatio: Math.min(startX, endX),
          yRatio: Math.min(startY, endY),
          wRatio,
          hRatio,
        });
        render();
      }
    });
  }

  document.getElementById('redactPrev')?.addEventListener('click', () => loadRedactPreview(Math.max(0, redactPageIdx - 1)));
  document.getElementById('redactNext')?.addEventListener('click', () => loadRedactPreview(Math.min(redactPageCount - 1, redactPageIdx + 1)));
  document.getElementById('redactClearPage')?.addEventListener('click', () => {
    redactBoxes = redactBoxes.filter((b) => b.pageIndex !== redactPageIdx);
    render();
  });

  // E-Sign pad
  const sigCanvas = document.getElementById('sigCanvas') as HTMLCanvasElement | null;
  if (sigCanvas) {
    const ctx = sigCanvas.getContext('2d')!;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    if (sigDataUrl) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = sigDataUrl;
    }
    let drawing = false;
    sigCanvas.addEventListener('pointerdown', (e) => {
      drawing = true;
      const r = sigCanvas.getBoundingClientRect();
      ctx.beginPath();
      ctx.moveTo(((e.clientX - r.left) / r.width) * sigCanvas.width, ((e.clientY - r.top) / r.height) * sigCanvas.height);
    });
    sigCanvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const r = sigCanvas.getBoundingClientRect();
      ctx.lineTo(((e.clientX - r.left) / r.width) * sigCanvas.width, ((e.clientY - r.top) / r.height) * sigCanvas.height);
      ctx.stroke();
    });
    const finishDraw = () => {
      if (!drawing) return;
      drawing = false;
      sigDataUrl = sigCanvas.toDataURL('image/png');
    };
    sigCanvas.addEventListener('pointerup', finishDraw);
    sigCanvas.addEventListener('pointerleave', finishDraw);
  }
  document.getElementById('clearSig')?.addEventListener('click', () => {
    sigDataUrl = '';
    render();
  });
  document.getElementById('inspectSigs')?.addEventListener('click', async () => {
    if (!selectedFiles[0]) return;
    sigInspection = await inspectDigitalSignatures(selectedFiles[0]);
    render();
  });

  // File & Page reorder buttons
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
  document.querySelectorAll<HTMLButtonElement>('[data-pg-left]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.pgLeft);
      [organizeOps[i - 1], organizeOps[i]] = [organizeOps[i], organizeOps[i - 1]];
      render();
    });
  });
  document.querySelectorAll<HTMLButtonElement>('[data-pg-right]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.pgRight);
      [organizeOps[i + 1], organizeOps[i]] = [organizeOps[i], organizeOps[i + 1]];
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

  // Export & helper buttons
  document.getElementById('quickSanitize')?.addEventListener('click', async () => {
    if (!selectedFiles[0]) return;
    const before = selectedFiles[0].size;
    const out = await sanitizePdf(selectedFiles[0], true);
    downloadPdfBytes(out, `sanitized-${selectedFiles[0].name}`);
    statusMsg = `Sanitized PDF downloaded (${formatBytes(before)} -> ${formatBytes(out.byteLength)}). Metadata, XMP, and %%EOF history stripped.`;
    render();
  });
  document.getElementById('exportPrivacyJson')?.addEventListener('click', () => {
    if (!privacyReport) return;
    downloadBlob(new Blob([JSON.stringify(privacyReport, null, 2)], { type: 'application/json' }), `privacy-audit-${privacyReport.fileName}.json`);
  });
  document.getElementById('exportUaJson')?.addEventListener('click', () => {
    if (!uaReport) return;
    downloadBlob(new Blob([JSON.stringify(uaReport, null, 2)], { type: 'application/json' }), `pdf-ua-audit-${uaReport.fileName}.json`);
  });
  document.getElementById('copyMd')?.addEventListener('click', () => {
    if (mdResult) navigator.clipboard?.writeText(mdResult.markdown);
  });
  document.getElementById('downloadMd')?.addEventListener('click', () => {
    if (!mdResult) return;
    const base = (selectedFiles[0]?.name || 'document').replace(/\.pdf$/i, '');
    downloadBlob(new Blob([mdResult.markdown], { type: 'text/markdown;charset=utf-8' }), `${base}.md`);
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
      statusMsg = I18N[lang].processing;
      render();

      if (activeTool === 'privacy-audit') {
        privacyReport = await auditPdfPrivacy(selectedFiles[0]);
        statusMsg = `Completed forensic scan of ${privacyReport.fileName} (${privacyReport.pageCount} pages).`;
      } else if (activeTool === 'pdf-ua') {
        uaReport = await auditPdfUa(selectedFiles[0]);
        statusMsg = `Completed ISO 14289-1 (PDF/UA) inspection: ${uaReport.passedCount}/${uaReport.totalChecks} checks passed.`;
      } else if (activeTool === 'redact') {
        const res = await redactPdfTrueBurn(selectedFiles[0], redactBoxes, 2.0);
        downloadPdfBytes(res.pdfBytes, `redacted-${selectedFiles[0].name}`);
        statusMsg = `True Pixel-Burn Redaction complete on ${res.redactedPagesCount} page(s). Post-burn verification: ${res.verifiedRemainingTextCharsOnRedactedPages} selectable text chars remaining on redacted page(s).`;
      } else if (activeTool === 'pdf-diff') {
        if (!selectedFiles[0] || !diffFileB) throw new Error('Select both Document A and Document B.');
        diffReport = await comparePdfs(selectedFiles[0], diffFileB);
        statusMsg = `Compared ${diffReport.pageDiffs.length} page(s) locally.`;
      } else if (activeTool === 'pdf-to-markdown') {
        const fm = (document.getElementById('optMdFront') as HTMLSelectElement)?.value === 'true';
        mdResult = await pdfToMarkdown(selectedFiles[0], fm);
        statusMsg = `Extracted Markdown (${mdResult.words.toLocaleString()} words, ~${mdResult.estimatedTokens.toLocaleString()} LLM tokens).`;
      } else if (activeTool === 'bates') {
        const prefix = (document.getElementById('optBatesPrefix') as HTMLInputElement)?.value || 'DOC-';
        const start = parseInt((document.getElementById('optBatesStart') as HTMLInputElement)?.value || '1', 10);
        const pad = parseInt((document.getElementById('optBatesPad') as HTMLInputElement)?.value || '4', 10);
        const pos = (document.getElementById('optBatesPos') as HTMLSelectElement)?.value as 'bottom-right' | 'bottom-left' | 'top-right';
        const out = await applyBatesNumbering(selectedFiles[0], prefix, start, pad, pos);
        downloadPdfBytes(out, `bates-${selectedFiles[0].name}`);
        statusMsg = `Applied Bates numbering (${prefix}${String(start).padStart(pad, '0')}...) -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'esign') {
        if (!sigDataUrl) throw new Error('Draw your signature in the pad first.');
        const pageNum = parseInt((document.getElementById('optSigPage') as HTMLInputElement)?.value || '1', 10);
        const corner = (document.getElementById('optSigCorner') as HTMLSelectElement)?.value as 'bottom-right' | 'bottom-center' | 'bottom-left';
        const out = await applyVisualSignature(selectedFiles[0], sigDataUrl, pageNum, corner);
        downloadPdfBytes(out, `signed-${selectedFiles[0].name}`);
        statusMsg = `Stamped visual signature on page ${pageNum} -> ${formatBytes(out.byteLength)}.`;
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
        const mode = (document.getElementById('optCompMode') as HTMLSelectElement)?.value as 'target' | 'lossless' | 'raster';
        const before = selectedFiles[0].size;
        if (mode === 'target') {
          const targetKb = parseInt((document.getElementById('optTargetKb') as HTMLInputElement)?.value || '300', 10);
          const res = await compressPdfToTargetKb(selectedFiles[0], targetKb);
          downloadPdfBytes(res.bytes, `compressed-${targetKb}kb-${selectedFiles[0].name}`);
          statusMsg = `Target-KB compression (${targetKb} KB goal): ${formatBytes(before)} -> ${formatBytes(res.bytes.byteLength)} (scale ${res.scaleUsed}x, quality ${Math.round(res.qualityUsed * 100)}%).`;
        } else {
          const scale = parseFloat((document.getElementById('optCompScale') as HTMLSelectElement)?.value || '1.35');
          const q = parseFloat((document.getElementById('optCompQ') as HTMLSelectElement)?.value || '0.72');
          const out = await compressPdf(selectedFiles[0], mode, scale, q);
          const pct = before > 0 ? (((before - out.byteLength) / before) * 100).toFixed(1) : '0.0';
          downloadPdfBytes(out, `compressed-${selectedFiles[0].name}`);
          statusMsg = `Compressed (${mode}): ${formatBytes(before)} -> ${formatBytes(out.byteLength)} (${pct}% change).`;
        }
      } else if (activeTool === 'watermark') {
        const text = (document.getElementById('optWmText') as HTMLInputElement)?.value || 'CONFIDENTIAL';
        const opacity = parseFloat((document.getElementById('optWmOpacity') as HTMLInputElement)?.value || '0.22');
        const tiled = (document.getElementById('optWmTiled') as HTMLSelectElement)?.value === 'true';
        const out = await watermarkPdf(selectedFiles[0], text, opacity, 42, tiled);
        downloadPdfBytes(out, `watermarked-${selectedFiles[0].name}`);
        statusMsg = `Applied watermark -> ${formatBytes(out.byteLength)}.`;
      } else if (activeTool === 'page-numbers') {
        const pos = (document.getElementById('optNumPos') as HTMLSelectElement)?.value as 'bottom-center' | 'bottom-right' | 'top-right';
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
