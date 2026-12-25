import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  addPageNumbersPdf,
  auditPdfPrivacy,
  auditPdfUa,
  mergePdfs,
  parsePageRange,
  rotateAndDeletePages,
  sanitizePdf,
  splitPdfExtract,
  watermarkPdf,
} from '../src/pdf-engines';
import { applyBatesNumbering, inspectDigitalSignatures } from '../src/advanced-engines';

async function makeTestPdf(
  pages = 2,
  opts: { author?: string; title?: string; appendFakeJs?: boolean } = {}
): Promise<File> {
  const doc = await PDFDocument.create();
  if (opts.author) doc.setAuthor(opts.author);
  if (opts.title) doc.setTitle(opts.title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([400, 600]);
    p.drawText(`Utilvo test page ${i + 1}`, { x: 40, y: 520, size: 14, font });
  }
  let bytes = await doc.save();
  if (opts.appendFakeJs) {
    const extra = new TextEncoder().encode('\n% /JavaScript /OpenAction\n%%EOF\n');
    const combined = new Uint8Array(bytes.length + extra.length);
    combined.set(bytes);
    combined.set(extra, bytes.length);
    bytes = combined;
  }
  return new File([new Uint8Array(bytes)], 'sample.pdf', { type: 'application/pdf' });
}

describe('Utilvo Local PDF v2.0 Core & Forensic Engines', () => {
  it('parses complex page ranges safely', () => {
    expect(parsePageRange('1-3, 5, 10-99', 6)).toEqual([0, 1, 2, 4]);
    expect(parsePageRange('5-99', 6)).toEqual([4, 5]);
    expect(parsePageRange('2', 4)).toEqual([1]);
  });

  it('detects metadata leaks, JS tokens, and stacked %%EOF revisions in privacy audit', async () => {
    const f = await makeTestPdf(2, { author: 'Confidential Analyst', title: 'Internal', appendFakeJs: true });
    const report = await auditPdfPrivacy(f);
    expect(report.pageCount).toBe(2);
    expect(report.eofRevisions).toBeGreaterThanOrEqual(2);
    expect(report.riskScore).toBeGreaterThanOrEqual(50);
    expect(report.metadata.Author).toBe('Confidential Analyst');
    expect(report.findings.some((x) => x.severity === 'risk')).toBe(true);
  });

  it('deep-sanitizes PDF metadata and strips stacked %%EOF history', async () => {
    const dirty = await makeTestPdf(2, { author: 'Secret User', title: 'Private', appendFakeJs: true });
    const cleanBytes = await sanitizePdf(dirty, true);
    const cleanFile = new File([new Uint8Array(cleanBytes)], 'clean.pdf', { type: 'application/pdf' });
    const cleanReport = await auditPdfPrivacy(cleanFile);
    expect(cleanReport.pageCount).toBe(2);
    expect(cleanReport.eofRevisions).toBe(1);
    expect(cleanReport.metadata.Author).toBeUndefined();
    expect(cleanReport.riskScore).toBe(0);
  });

  it('audits ISO 14289-1 (PDF/UA) compliance checks', async () => {
    const f = await makeTestPdf(1, { title: 'Accessible Doc' });
    const ua = await auditPdfUa(f);
    expect(ua.pageCount).toBe(1);
    expect(ua.totalChecks).toBe(6);
    expect(ua.checks.find((c) => c.criterion.includes('StructTreeRoot'))?.status).toBe('fail');
  });

  it('merges, splits, rotates/deletes, watermarks, numbers, and Bates-stamps real PDFs', async () => {
    const f1 = await makeTestPdf(2);
    const f2 = await makeTestPdf(3);

    const mergedBytes = await mergePdfs([f1, f2]);
    const mergedDoc = await PDFDocument.load(mergedBytes);
    expect(mergedDoc.getPageCount()).toBe(5);

    const mergedFile = new File([new Uint8Array(mergedBytes)], 'merged.pdf', { type: 'application/pdf' });
    const extracted = await splitPdfExtract(mergedFile, '1-2, 5');
    expect((await PDFDocument.load(extracted)).getPageCount()).toBe(3);

    const rotated = await rotateAndDeletePages(f1, [
      { index: 0, rotation: 90, keep: true },
      { index: 1, rotation: 0, keep: false },
    ]);
    const rotDoc = await PDFDocument.load(rotated);
    expect(rotDoc.getPageCount()).toBe(1);
    expect(rotDoc.getPage(0).getRotation().angle).toBe(90);

    const wm = await watermarkPdf(f1, 'DRAFT', 0.25, 36, true);
    expect((await PDFDocument.load(wm)).getPageCount()).toBe(2);

    const num = await addPageNumbersPdf(f1, 'bottom-center');
    expect((await PDFDocument.load(num)).getPageCount()).toBe(2);

    const bates = await applyBatesNumbering(f2, 'EXH-', 10, 4, 'bottom-right');
    expect((await PDFDocument.load(bates)).getPageCount()).toBe(3);

    const sigs = await inspectDigitalSignatures(f1);
    expect(sigs.hasSignatures).toBe(false);
  });
});
