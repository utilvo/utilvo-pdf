import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';

export interface RedactionBox {
  pageIndex: number; // 0-based
  xRatio: number; // 0..1 of page width
  yRatio: number; // 0..1 from top of page
  wRatio: number;
  hRatio: number;
}

export interface RedactionResult {
  pdfBytes: Uint8Array;
  redactedPagesCount: number;
  verifiedRemainingTextCharsOnRedactedPages: number;
}

/**
 * True Pixel-Burn Redaction:
 * Rasterizes every page that contains redaction boxes onto an offscreen canvas,
 * permanently burns opaque black rectangles into the raster pixels, embeds the
 * flattened JPEG/PNG page into a brand-new PDF (stripping all underlying text
 * streams, hidden annotations, and %%EOF history), and verifies 0 selectable text
 * chars remain on every redacted page.
 */
export async function redactPdfTrueBurn(
  file: File,
  boxes: RedactionBox[],
  renderScale = 2.0
): Promise<RedactionResult> {
  if (boxes.length === 0) throw new Error('Draw at least one redaction box first.');

  const srcBytes = new Uint8Array(await file.arrayBuffer());
  const srcLibDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  const pdfJsDoc = await pdfjsLib.getDocument({ data: srcBytes.slice() }).promise;
  const outDoc = await PDFDocument.create({ updateMetadata: false });

  const boxesByPage = new Map<number, RedactionBox[]>();
  for (const b of boxes) {
    const list = boxesByPage.get(b.pageIndex) || [];
    list.push(b);
    boxesByPage.set(b.pageIndex, list);
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  for (let i = 0; i < pdfJsDoc.numPages; i++) {
    const pageBoxes = boxesByPage.get(i);
    if (!pageBoxes || pageBoxes.length === 0) {
      const [copied] = await outDoc.copyPages(srcLibDoc, [i]);
      outDoc.addPage(copied);
      continue;
    }

    const page = await pdfJsDoc.getPage(i + 1);
    const origVp = page.getViewport({ scale: 1 });
    const hiVp = page.getViewport({ scale: renderScale });

    canvas.width = Math.max(1, Math.floor(hiVp.width));
    canvas.height = Math.max(1, Math.floor(hiVp.height));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: hiVp }).promise;

    // Permanently burn opaque black rectangles into pixel buffer
    ctx.fillStyle = '#000000';
    for (const box of pageBoxes) {
      ctx.fillRect(
        Math.floor(box.xRatio * canvas.width),
        Math.floor(box.yRatio * canvas.height),
        Math.ceil(box.wRatio * canvas.width),
        Math.ceil(box.hRatio * canvas.height)
      );
    }

    const dataUrl = canvas.toDataURL('image/png');
    const pngBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await outDoc.embedPng(pngBytes);
    const newPage = outDoc.addPage([origVp.width, origVp.height]);
    newPage.drawImage(embedded, { x: 0, y: 0, width: origVp.width, height: origVp.height });
  }

  // Strip metadata completely on redacted output (including /Info dictionary & timestamps)
  delete outDoc.context.trailerInfo.Info;

  const pdfBytes = await outDoc.save({ useObjectStreams: true });

  // Post-burn verification: confirm zero selectable text remains on redacted pages
  let verifiedRemainingTextCharsOnRedactedPages = 0;
  const verifyDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
  for (const pageIdx of boxesByPage.keys()) {
    const p = await verifyDoc.getPage(pageIdx + 1);
    const tc = await p.getTextContent();
    for (const it of tc.items) {
      if ('str' in it) verifiedRemainingTextCharsOnRedactedPages += it.str.trim().length;
    }
  }

  return {
    pdfBytes,
    redactedPagesCount: boxesByPage.size,
    verifiedRemainingTextCharsOnRedactedPages,
  };
}

export interface PageDiffResult {
  pageNumber: number;
  addedLines: string[];
  removedLines: string[];
  changedPixelPercent: number;
  diffImageDataUrl: string;
}

export interface PdfDiffReport {
  fileA: string;
  fileB: string;
  pagesA: number;
  pagesB: number;
  pageDiffs: PageDiffResult[];
}

export async function comparePdfs(fileA: File, fileB: File, maxPages = 15): Promise<PdfDiffReport> {
  const bytesA = new Uint8Array(await fileA.arrayBuffer());
  const bytesB = new Uint8Array(await fileB.arrayBuffer());
  const docA = await pdfjsLib.getDocument({ data: bytesA }).promise;
  const docB = await pdfjsLib.getDocument({ data: bytesB }).promise;

  const limit = Math.min(maxPages, Math.max(docA.numPages, docB.numPages));
  const pageDiffs: PageDiffResult[] = [];

  for (let p = 1; p <= limit; p++) {
    const cA = document.createElement('canvas');
    const cB = document.createElement('canvas');
    let linesA: string[] = [];
    let linesB: string[] = [];

    if (p <= docA.numPages) {
      const pageA = await docA.getPage(p);
      const vpA = pageA.getViewport({ scale: 1.0 });
      cA.width = Math.max(1, Math.floor(vpA.width));
      cA.height = Math.max(1, Math.floor(vpA.height));
      const ctxA = cA.getContext('2d')!;
      ctxA.fillStyle = '#ffffff';
      ctxA.fillRect(0, 0, cA.width, cA.height);
      await pageA.render({ canvasContext: ctxA, viewport: vpA }).promise;
      const tcA = await pageA.getTextContent();
      linesA = extractLogicalLines(tcA.items);
    }

    if (p <= docB.numPages) {
      const pageB = await docB.getPage(p);
      const vpB = pageB.getViewport({ scale: 1.0 });
      cB.width = Math.max(1, Math.floor(vpB.width));
      cB.height = Math.max(1, Math.floor(vpB.height));
      const ctxB = cB.getContext('2d')!;
      ctxB.fillStyle = '#ffffff';
      ctxB.fillRect(0, 0, cB.width, cB.height);
      await pageB.render({ canvasContext: ctxB, viewport: vpB }).promise;
      const tcB = await pageB.getTextContent();
      linesB = extractLogicalLines(tcB.items);
    }

    const w = Math.max(cA.width || 1, cB.width || 1);
    const h = Math.max(cA.height || 1, cB.height || 1);
    const normA = document.createElement('canvas');
    const normB = document.createElement('canvas');
    const outC = document.createElement('canvas');
    normA.width = normB.width = outC.width = w;
    normA.height = normB.height = outC.height = h;
    const ctxNA = normA.getContext('2d')!;
    const ctxNB = normB.getContext('2d')!;
    const ctxOut = outC.getContext('2d')!;
    ctxNA.fillStyle = '#ffffff';
    ctxNA.fillRect(0, 0, w, h);
    ctxNB.fillStyle = '#ffffff';
    ctxNB.fillRect(0, 0, w, h);
    if (cA.width) ctxNA.drawImage(cA, 0, 0);
    if (cB.width) ctxNB.drawImage(cB, 0, 0);

    const imgA = ctxNA.getImageData(0, 0, w, h);
    const imgB = ctxNB.getImageData(0, 0, w, h);
    const outImg = ctxOut.createImageData(w, h);

    let changedPixels = 0;
    const totalPixels = w * h;
    for (let idx = 0; idx < imgA.data.length; idx += 4) {
      const dr = Math.abs(imgA.data[idx] - imgB.data[idx]);
      const dg = Math.abs(imgA.data[idx + 1] - imgB.data[idx + 1]);
      const db = Math.abs(imgA.data[idx + 2] - imgB.data[idx + 2]);
      if (dr + dg + db > 45) {
        changedPixels++;
        outImg.data[idx] = 239;
        outImg.data[idx + 1] = 68;
        outImg.data[idx + 2] = 68;
        outImg.data[idx + 3] = 255;
      } else {
        const gray = Math.round((imgB.data[idx] + imgB.data[idx + 1] + imgB.data[idx + 2]) / 3);
        const faded = Math.min(255, Math.round(gray * 0.6 + 102));
        outImg.data[idx] = faded;
        outImg.data[idx + 1] = faded;
        outImg.data[idx + 2] = faded;
        outImg.data[idx + 3] = 255;
      }
    }
    ctxOut.putImageData(outImg, 0, 0);

    const setA = new Set(linesA);
    const setB = new Set(linesB);
    const removedLines = linesA.filter((l) => !setB.has(l));
    const addedLines = linesB.filter((l) => !setA.has(l));

    pageDiffs.push({
      pageNumber: p,
      addedLines,
      removedLines,
      changedPixelPercent: Number(((changedPixels / totalPixels) * 100).toFixed(2)),
      diffImageDataUrl: outC.toDataURL('image/png'),
    });
  }

  return {
    fileA: fileA.name,
    fileB: fileB.name,
    pagesA: docA.numPages,
    pagesB: docB.numPages,
    pageDiffs,
  };
}

function extractLogicalLines(items: unknown[]): string[] {
  const byY = new Map<number, { x: number; text: string }[]>();
  for (const raw of items) {
    if (!raw || typeof raw !== 'object' || !('str' in raw)) continue;
    const it = raw as { str: string; transform?: number[] };
    const s = it.str.trim();
    if (!s) continue;
    const y = Math.round(((it.transform && it.transform[5]) || 0) / 4) * 4;
    const x = (it.transform && it.transform[4]) || 0;
    const row = byY.get(y) || [];
    row.push({ x, text: s });
    byY.set(y, row);
  }
  const ys = Array.from(byY.keys()).sort((a, b) => b - a);
  return ys
    .map((y) =>
      byY
        .get(y)!
        .sort((a, b) => a.x - b.x)
        .map((c) => c.text)
        .join(' ')
        .trim()
    )
    .filter(Boolean);
}

export interface MarkdownExtractionResult {
  markdown: string;
  pages: number;
  words: number;
  estimatedTokens: number;
}

/**
 * LLM / RAG-ready local PDF-to-Markdown extractor using typographic font-height heuristics.
 */
export async function pdfToMarkdown(file: File, includeFrontmatter = true): Promise<MarkdownExtractionResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const pageBlocks: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();

    interface Span {
      x: number;
      y: number;
      h: number;
      str: string;
    }
    const spans: Span[] = [];
    for (const raw of tc.items) {
      if (!raw || typeof raw !== 'object' || !('str' in raw)) continue;
      const it = raw as { str: string; height?: number; transform?: number[] };
      if (!it.str.trim()) continue;
      const h = Math.abs(it.height || (it.transform ? it.transform[0] : 11)) || 11;
      const x = it.transform ? it.transform[4] : 0;
      const y = it.transform ? it.transform[5] : 0;
      spans.push({ x, y, h, str: it.str.trim() });
    }

    const heights = spans.map((s) => s.h).sort((a, b) => a - b);
    const bodyHeight = heights.length ? heights[Math.floor(heights.length * 0.5)] : 11;

    // Group spans into horizontal lines
    const lineMap = new Map<number, Span[]>();
    for (const sp of spans) {
      const yKey = Math.round(sp.y / 4) * 4;
      const arr = lineMap.get(yKey) || [];
      arr.push(sp);
      lineMap.set(yKey, arr);
    }

    const sortedYs = Array.from(lineMap.keys()).sort((a, b) => b - a);
    const mdLines: string[] = [];
    for (const yKey of sortedYs) {
      const row = lineMap.get(yKey)!.sort((a, b) => a.x - b.x);
      const maxH = Math.max(...row.map((r) => r.h));
      const lineText = row.map((r) => r.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!lineText) continue;

      if (maxH >= bodyHeight * 1.55 && lineText.length < 140) {
        mdLines.push(`# ${lineText}`);
      } else if (maxH >= bodyHeight * 1.25 && lineText.length < 160) {
        mdLines.push(`## ${lineText}`);
      } else if (/^[•\-*▪◦]\s*/.test(lineText)) {
        mdLines.push(`- ${lineText.replace(/^[•\-*▪◦]\s*/, '')}`);
      } else {
        mdLines.push(lineText);
      }
    }

    pageBlocks.push(`<!-- Page ${p} -->\n\n${mdLines.join('\n\n')}`);
  }

  const bodyMd = pageBlocks.join('\n\n---\n\n');
  const words = bodyMd.trim() ? bodyMd.trim().split(/\s+/).length : 0;
  const estimatedTokens = Math.ceil(words * 1.33);

  const frontmatter = includeFrontmatter
    ? `---\nsource: "${file.name.replace(/"/g, '\\"')}"\npages: ${pdf.numPages}\nwords: ${words}\nestimated_tokens: ${estimatedTokens}\nextracted_locally: true\ntool: "Utilvo Local PDF v2.0"\n---\n\n`
    : '';

  return {
    markdown: frontmatter + bodyMd,
    pages: pdf.numPages,
    words,
    estimatedTokens,
  };
}

/**
 * Legal Bates Numbering (e.g., EXHIBIT-0001, EXHIBIT-0002 ...)
 */
export async function applyBatesNumbering(
  file: File,
  prefix = 'DOC-',
  startNumber = 1,
  padDigits = 4,
  position: 'bottom-right' | 'bottom-left' | 'top-right' = 'bottom-right'
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.CourierBold);
  const pages = doc.getPages();

  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const numStr = String(startNumber + i).padStart(Math.max(1, padDigits), '0');
    const stamp = `${prefix}${numStr}`;
    const size = 10;
    const tw = font.widthOfTextAtSize(stamp, size);

    let x = width - tw - 24;
    let y = 18;
    if (position === 'bottom-left') {
      x = 24;
      y = 18;
    } else if (position === 'top-right') {
      x = width - tw - 24;
      y = height - 24;
    }

    page.drawRectangle({
      x: x - 4,
      y: y - 3,
      width: tw + 8,
      height: size + 6,
      color: rgb(1, 1, 1),
      opacity: 0.85,
    });
    page.drawText(stamp, { x, y, size, font, color: rgb(0.08, 0.08, 0.12) });
  });

  return doc.save({ useObjectStreams: true });
}

/**
 * Compress PDF toward a target KB ceiling via local iterative raster quality search.
 */
export async function compressPdfToTargetKb(
  file: File,
  targetKb: number
): Promise<{ bytes: Uint8Array; achievedKb: number; scaleUsed: number; qualityUsed: number }> {
  const srcBytes = new Uint8Array(await file.arrayBuffer());
  const targetBytes = Math.max(20, targetKb) * 1024;

  // Fast lossless attempt first
  const srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  const cleanDoc = await PDFDocument.create();
  const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
  copied.forEach((p) => cleanDoc.addPage(p));
  const lossless = await cleanDoc.save({ useObjectStreams: true });
  if (lossless.byteLength <= targetBytes) {
    return {
      bytes: lossless,
      achievedKb: Math.round(lossless.byteLength / 1024),
      scaleUsed: 1.0,
      qualityUsed: 1.0,
    };
  }

  const pdfJs = await pdfjsLib.getDocument({ data: srcBytes.slice() }).promise;
  const presets: [number, number][] = [
    [1.5, 0.78],
    [1.3, 0.65],
    [1.1, 0.55],
    [0.95, 0.45],
    [0.8, 0.35],
    [0.65, 0.28],
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  let bestBytes = lossless;
  let bestScale = 1.0;
  let bestQ = 1.0;

  for (const [scale, q] of presets) {
    const out = await PDFDocument.create();
    for (let p = 1; p <= pdfJs.numPages; p++) {
      const page = await pdfJs.getPage(p);
      const origVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      const jpgBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
      const img = await out.embedJpg(jpgBytes);
      const outPage = out.addPage([origVp.width, origVp.height]);
      outPage.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
    }
    const candidate = await out.save({ useObjectStreams: true });
    if (candidate.byteLength < bestBytes.byteLength) {
      bestBytes = candidate;
      bestScale = scale;
      bestQ = q;
    }
    if (candidate.byteLength <= targetBytes) break;
  }

  return {
    bytes: bestBytes,
    achievedKb: Math.round(bestBytes.byteLength / 1024),
    scaleUsed: bestScale,
    qualityUsed: bestQ,
  };
}

/**
 * Inspect embedded PKCS#7 / ByteRange cryptographic digital signatures in raw PDF bytes
 */
export interface SignatureInspection {
  hasSignatures: boolean;
  signatureFieldCount: number;
  byteRangesFound: number;
  subFilters: string[];
  signerNames: string[];
}

export async function inspectDigitalSignatures(file: File): Promise<SignatureInspection> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunkSize = 0x8000;
  let raw = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    raw += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }

  const sigFields = (raw.match(/\/FT\s*\/Sig\b|\/Type\s*\/Sig\b/g) || []).length;
  const byteRanges = (raw.match(/\/ByteRange\s*\[/g) || []).length;
  const subFilters = Array.from(new Set((raw.match(/\/SubFilter\s*\/([A-Za-z0-9._-]+)/g) || []).map((m) => m.replace(/\/SubFilter\s*\//, ''))));
  const signerNames = Array.from(new Set((raw.match(/\/Name\s*\(([^)]{1,120})\)/g) || []).map((m) => m.replace(/^\/Name\s*\(|\)$/g, ''))));

  return {
    hasSignatures: sigFields > 0 || byteRanges > 0,
    signatureFieldCount: sigFields,
    byteRangesFound: byteRanges,
    subFilters,
    signerNames: signerNames.slice(0, 10),
  };
}

/**
 * Stamp a PNG signature (drawn on canvas) onto a chosen page & corner
 */
export async function applyVisualSignature(
  file: File,
  signaturePngDataUrl: string,
  pageNumber: number,
  corner: 'bottom-right' | 'bottom-left' | 'bottom-center' = 'bottom-right',
  widthPt = 160
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const pages = doc.getPages();
  const idx = Math.min(pages.length - 1, Math.max(0, pageNumber - 1));
  const page = pages[idx];
  const { width } = page.getSize();

  const pngBytes = Uint8Array.from(atob(signaturePngDataUrl.split(',')[1]), (c) => c.charCodeAt(0));
  const img = await doc.embedPng(pngBytes);
  const heightPt = (img.height / img.width) * widthPt;

  let x = width - widthPt - 36;
  if (corner === 'bottom-left') x = 36;
  if (corner === 'bottom-center') x = (width - widthPt) / 2;

  page.drawImage(img, { x, y: 36, width: widthPt, height: heightPt });
  return doc.save({ useObjectStreams: true });
}

/**
 * Render low-res page thumbnails via PDF.js for visual page organizer & redaction preview
 */
export async function renderPageThumbnail(file: File, pageIndex: number, scale = 0.45): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const page = await pdf.getPage(pageIndex + 1);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return canvas.toDataURL('image/png');
}
