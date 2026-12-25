import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';

export interface AuditFinding {
  category: string;
  severity: 'pass' | 'warn' | 'risk';
  detail: string;
}

export interface PrivacyAuditReport {
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  eofRevisions: number;
  riskScore: number;
  metadata: Record<string, string>;
  findings: AuditFinding[];
}

export interface PdfUaCheck {
  criterion: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface PdfUaReport {
  fileName: string;
  pageCount: number;
  passedCount: number;
  totalChecks: number;
  checks: PdfUaCheck[];
}

function decodeLatin1(bytes: Uint8Array): string {
  // Fast safe scan of raw PDF structure tokens without allocating massive UTF-8 strings
  const chunkSize = 0x8000;
  let out = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    out += String.fromCharCode(...slice);
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes);
  downloadBlob(new Blob([copy], { type: 'application/pdf' }), filename);
}

export async function auditPdfPrivacy(file: File): Promise<PrivacyAuditReport> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const raw = decodeLatin1(buf);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });

  const eofRevisions = (raw.match(/%%EOF/g) || []).length;
  const hasJs = /\/JavaScript\b|\/JS\b/.test(raw);
  const hasOpenAction = /\/OpenAction\b|\/AA\b/.test(raw);
  const hasLaunch = /\/Launch\b/.test(raw);
  const uriMatches = raw.match(/\/URI\s*\(([^)]{1,200})\)/g) || [];
  const hasEmbeddedFiles = /\/EmbeddedFiles\b|\/Filespec\b/.test(raw);
  const hasXmp = /<x:xmpmeta\b|\/Metadata\b/.test(raw);
  const hasAcroForm = /\/AcroForm\b/.test(raw);
  const isEncrypted = doc.isEncrypted;

  const metadata: Record<string, string> = {};
  const metaPairs: [string, string | Date | undefined][] = [
    ['Title', doc.getTitle()],
    ['Author', doc.getAuthor()],
    ['Subject', doc.getSubject()],
    ['Creator', doc.getCreator()],
    ['Producer', doc.getProducer()],
    ['Keywords', doc.getKeywords()],
    ['CreationDate', doc.getCreationDate()],
    ['ModDate', doc.getModificationDate()],
  ];
  for (const [k, v] of metaPairs) {
    if (v !== undefined && String(v).trim() !== '') {
      metadata[k] = v instanceof Date ? v.toISOString() : String(v);
    }
  }

  const findings: AuditFinding[] = [];
  let riskScore = 0;

  if (hasJs || hasLaunch) {
    riskScore += 35;
    findings.push({
      category: 'Active Scripts / Launch Actions',
      severity: 'risk',
      detail: `Detected ${[hasJs && '/JavaScript', hasLaunch && '/Launch'].filter(Boolean).join(' & ')} tokens in the PDF object stream.`,
    });
  } else {
    findings.push({
      category: 'Active Scripts / Launch Actions',
      severity: 'pass',
      detail: 'No /JavaScript, /JS, or /Launch actions detected.',
    });
  }

  if (hasOpenAction) {
    riskScore += 15;
    findings.push({
      category: 'Auto-Trigger Actions (/OpenAction, /AA)',
      severity: 'warn',
      detail: 'Document defines automatic viewer trigger dictionaries (/OpenAction or /AA).',
    });
  } else {
    findings.push({
      category: 'Auto-Trigger Actions',
      severity: 'pass',
      detail: 'No /OpenAction or /AA automatic triggers found.',
    });
  }

  if (eofRevisions > 1) {
    riskScore += 20;
    findings.push({
      category: 'Incremental Update History (%%EOF)',
      severity: 'warn',
      detail: `Found ${eofRevisions} %%EOF markers. Prior pre-edit or unredacted objects may remain recoverable inside older revisions.`,
    });
  } else {
    findings.push({
      category: 'Incremental Update History (%%EOF)',
      severity: 'pass',
      detail: 'Single revision (1 %%EOF marker). No stacked incremental edit history.',
    });
  }

  const metaCount = Object.keys(metadata).length;
  if (metaCount > 0 || hasXmp) {
    riskScore += Math.min(20, metaCount * 3 + (hasXmp ? 6 : 0));
    findings.push({
      category: 'Document Info & XMP Metadata',
      severity: 'warn',
      detail: `Found ${metaCount} populated Info dictionary field(s)${hasXmp ? ' plus embedded XMP XML stream' : ''} (may expose author name, software, or timestamps).`,
    });
  } else {
    findings.push({
      category: 'Document Info & XMP Metadata',
      severity: 'pass',
      detail: 'Document Info fields and XMP metadata streams are clean.',
    });
  }

  if (uriMatches.length > 0) {
    riskScore += 5;
    findings.push({
      category: 'External /URI Links',
      severity: 'warn',
      detail: `Found ${uriMatches.length} external URI action(s) embedded in link annotations.`,
    });
  } else {
    findings.push({
      category: 'External /URI Links',
      severity: 'pass',
      detail: 'No external /URI hyperlink actions detected.',
    });
  }

  if (hasEmbeddedFiles) {
    riskScore += 10;
    findings.push({
      category: 'Embedded Attachments',
      severity: 'warn',
      detail: 'Contains /EmbeddedFiles or /Filespec entries (inspect attachments before sharing).',
    });
  } else {
    findings.push({
      category: 'Embedded Attachments',
      severity: 'pass',
      detail: 'No hidden embedded file attachments detected.',
    });
  }

  if (hasAcroForm) {
    findings.push({
      category: 'Interactive AcroForm Fields',
      severity: 'warn',
      detail: 'Contains editable AcroForm fields (flatten before external distribution).',
    });
  }

  if (isEncrypted) {
    findings.push({
      category: 'Encryption',
      severity: 'warn',
      detail: 'PDF declares encryption dictionary; encrypted streams cannot be fully inspected without decryption.',
    });
  }

  return {
    fileName: file.name,
    fileSizeBytes: buf.byteLength,
    pageCount: doc.getPageCount(),
    eofRevisions,
    riskScore: Math.min(100, riskScore),
    metadata,
    findings,
  };
}

export async function auditPdfUa(file: File): Promise<PdfUaReport> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const raw = decodeLatin1(buf);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });

  const hasStructTree = /\/StructTreeRoot\b/.test(raw);
  const hasMarked = /\/Marked\s+true\b/.test(raw);
  const langMatch = raw.match(/\/Lang\s*\(([^)]+)\)/);
  const hasDisplayDocTitle = /\/DisplayDocTitle\s+true\b/.test(raw);
  const title = (doc.getTitle() || '').trim();
  const hasOutlines = /\/Outlines\b/.test(raw);
  const hasEmbeddedFont = /\/FontFile(?:2|3)?\b/.test(raw);

  const checks: PdfUaCheck[] = [
    {
      criterion: 'Tagged Structure Tree (/StructTreeRoot)',
      status: hasStructTree ? 'pass' : 'fail',
      detail: hasStructTree
        ? 'Logical reading-order structure tree present.'
        : 'Missing /StructTreeRoot (screen readers cannot navigate semantic headings/tables).',
    },
    {
      criterion: 'MarkInfo Flag (/Marked true)',
      status: hasMarked ? 'pass' : 'fail',
      detail: hasMarked
        ? 'Document explicitly declares /Marked true.'
        : 'Missing /MarkInfo << /Marked true >> required by ISO 14289-1.',
    },
    {
      criterion: 'Document Natural Language (/Lang)',
      status: langMatch ? 'pass' : 'fail',
      detail: langMatch
        ? `Primary language declared: "${langMatch[1]}".`
        : 'Missing /Lang tag in Catalog (e.g., en-US); assistive technologies cannot pick the right speech engine.',
    },
    {
      criterion: 'Document Title & DisplayDocTitle',
      status: title && hasDisplayDocTitle ? 'pass' : title ? 'warn' : 'fail',
      detail:
        title && hasDisplayDocTitle
          ? `Title "${title}" set with /DisplayDocTitle true.`
          : title
            ? `Title "${title}" present, but /ViewerPreferences /DisplayDocTitle true is missing.`
            : 'Missing document Title metadata.',
    },
    {
      criterion: 'Navigation Bookmarks (/Outlines)',
      status: hasOutlines || doc.getPageCount() <= 4 ? 'pass' : 'warn',
      detail: hasOutlines
        ? 'Bookmark outline tree present.'
        : doc.getPageCount() <= 4
          ? 'Short document (<=4 pages); outline optional.'
          : 'Multi-page document lacks /Outlines bookmarks for quick navigation.',
    },
    {
      criterion: 'Embedded Font Programs (/FontFile*)',
      status: hasEmbeddedFont ? 'pass' : 'warn',
      detail: hasEmbeddedFont
        ? 'Embedded font stream(s) detected.'
        : 'No /FontFile streams detected (verify standard fonts or vector outlines).',
    },
  ];

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  return {
    fileName: file.name,
    pageCount: doc.getPageCount(),
    passedCount,
    totalChecks: checks.length,
    checks,
  };
}

export async function sanitizePdf(file: File, flattenForms = true): Promise<Uint8Array> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });

  if (flattenForms) {
    try {
      srcDoc.getForm().flatten();
    } catch {
      // No AcroForm present
    }
  }

  // Copy pages into a brand-new PDFDocument with updateMetadata:false to purge %%EOF history, XMP, and /Info fingerprints
  const cleanDoc = await PDFDocument.create({ updateMetadata: false });
  const pages = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
  pages.forEach((p) => cleanDoc.addPage(p));
  delete cleanDoc.context.trailerInfo.Info;

  return cleanDoc.save({ useObjectStreams: true, updateFieldAppearances: false });
}

export async function mergePdfs(files: File[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }
  return merged.save({ useObjectStreams: true });
}

export function parsePageRange(spec: string, totalPages: number): number[] {
  const out = new Set<number>();
  for (const part of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const rawA = parseInt(aStr, 10);
      const rawB = parseInt(bStr, 10);
      if (Number.isNaN(rawA) && Number.isNaN(rawB)) continue;
      const start = Number.isNaN(rawA) ? 1 : rawA;
      const end = Number.isNaN(rawB) ? totalPages : rawB;
      const lo = Math.max(1, Math.min(start, end));
      const hi = Math.min(totalPages, Math.max(start, end));
      if (lo <= hi) {
        for (let p = lo; p <= hi; p++) out.add(p - 1);
      }
    } else {
      const p = parseInt(part, 10);
      if (p >= 1 && p <= totalPages) out.add(p - 1);
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}

export async function splitPdfExtract(file: File, rangeSpec: string): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const indices = parsePageRange(rangeSpec, src.getPageCount());
  if (indices.length === 0) throw new Error('No valid pages matched that range.');
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  pages.forEach((p) => out.addPage(p));
  return out.save({ useObjectStreams: true });
}

export async function splitPdfBurstZip(file: File): Promise<Blob> {
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const zip = new JSZip();
  const base = file.name.replace(/\.pdf$/i, '');
  for (let i = 0; i < src.getPageCount(); i++) {
    const single = await PDFDocument.create();
    const [page] = await single.copyPages(src, [i]);
    single.addPage(page);
    const bytes = await single.save({ useObjectStreams: true });
    zip.file(`${base}-page-${String(i + 1).padStart(3, '0')}.pdf`, bytes);
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function rotateAndDeletePages(
  file: File,
  ops: { index: number; rotation: number; keep: boolean }[]
): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const kept = ops.filter((o) => o.keep);
  if (kept.length === 0) throw new Error('At least one page must remain.');
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, kept.map((k) => k.index));
  copied.forEach((page, idx) => {
    const cur = page.getRotation().angle;
    page.setRotation(degrees((cur + kept[idx].rotation) % 360));
    out.addPage(page);
  });
  return out.save({ useObjectStreams: true });
}

export async function compressPdf(
  file: File,
  mode: 'lossless' | 'raster',
  scale = 1.25,
  jpegQuality = 0.72
): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (mode === 'lossless') {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const clean = await PDFDocument.create();
    const pages = await clean.copyPages(src, src.getPageIndices());
    pages.forEach((p) => clean.addPage(p));
    return clean.save({ useObjectStreams: true, addDefaultPage: false });
  }

  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdf = await loadingTask.promise;
  const out = await PDFDocument.create();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const origViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale });
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
    const jpgBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await out.embedJpg(jpgBytes);
    const outPage = out.addPage([origViewport.width, origViewport.height]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });
  }
  return out.save({ useObjectStreams: true });
}

export async function watermarkPdf(
  file: File,
  text: string,
  opacity = 0.25,
  fontSize = 42,
  tiled = false
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    if (tiled) {
      for (let x = 40; x < width; x += 220) {
        for (let y = 60; y < height; y += 180) {
          page.drawText(text, {
            x,
            y,
            size: Math.max(12, Math.round(fontSize * 0.55)),
            font,
            color: rgb(0.45, 0.45, 0.5),
            opacity,
            rotate: degrees(35),
          });
        }
      }
    } else {
      const tw = font.widthOfTextAtSize(text, fontSize);
      page.drawText(text, {
        x: Math.max(20, (width - tw * 0.7) / 2),
        y: height / 2,
        size: fontSize,
        font,
        color: rgb(0.45, 0.45, 0.5),
        opacity,
        rotate: degrees(40),
      });
    }
  }
  return doc.save({ useObjectStreams: true });
}

export async function addPageNumbersPdf(
  file: File,
  position: 'bottom-center' | 'bottom-right' | 'top-right' = 'bottom-center'
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const label = `Page ${i + 1} of ${total}`;
    const size = 10;
    const tw = font.widthOfTextAtSize(label, size);
    let x = (width - tw) / 2;
    let y = 22;
    if (position === 'bottom-right') {
      x = width - tw - 28;
      y = 22;
    } else if (position === 'top-right') {
      x = width - tw - 28;
      y = height - 28;
    }
    page.drawText(label, { x, y, size, font, color: rgb(0.25, 0.25, 0.3) });
  });
  return doc.save({ useObjectStreams: true });
}

async function fileToPngBytes(file: File): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
  return Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
}

export async function imagesToPdf(
  files: File[],
  pageMode: 'fit' | 'a4' | 'letter' = 'fit'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const file of files) {
    const raw = new Uint8Array(await file.arrayBuffer());
    const mime = file.type.toLowerCase();
    const img =
      mime === 'image/jpeg' || mime === 'image/jpg'
        ? await doc.embedJpg(raw)
        : mime === 'image/png'
          ? await doc.embedPng(raw)
          : await doc.embedPng(await fileToPngBytes(file));

    if (pageMode === 'fit') {
      const page = doc.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else {
      const [pw, ph] = pageMode === 'a4' ? [595.28, 841.89] : [612, 792];
      const page = doc.addPage([pw, ph]);
      const margin = 28;
      const scale = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
  }
  return doc.save({ useObjectStreams: true });
}

export async function pdfToImages(
  file: File,
  format: 'png' | 'jpeg' = 'png',
  scale = 2
): Promise<{ blob: Blob; filename: string; count: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const base = file.name.replace(/\.pdf$/i, '');
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';

  if (pdf.numPages === 1) {
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), mime, 0.92));
    return { blob, filename: `${base}-page-1.${ext}`, count: 1 };
  }

  const zip = new JSZip();
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), mime, 0.92));
    zip.file(`${base}-page-${String(p).padStart(3, '0')}.${ext}`, blob);
  }
  return {
    blob: await zip.generateAsync({ type: 'blob' }),
    filename: `${base}-${ext}-pages.zip`,
    count: pdf.numPages,
  };
}

export async function extractPdfText(file: File): Promise<{ text: string; pages: number; words: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const parts: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const line = content.items.map((it) => ('str' in it ? it.str : '')).join(' ');
    parts.push(`--- Page ${p} ---\n${line}`);
  }
  const text = parts.join('\n\n');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return { text, pages: pdf.numPages, words };
}
