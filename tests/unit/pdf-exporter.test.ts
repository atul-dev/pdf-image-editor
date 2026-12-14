import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import type { PageDescriptor, ResizeSpec, SourceDocumentInfo } from '@/types/document';
import { analyzePdf } from '@/lib/pdf/pdf-analyzer';
import { buildPdf, PRODUCER, verifyPdf } from '@/lib/pdf/pdf-exporter';
import { createInitialPages, deletePages, insertBlankPages, resizePages } from '@/lib/pdf/pdf-editor';
import { computePlacement, getPageSize } from '@/lib/pdf/geometry';
import { PdfError } from '@/lib/pdf/errors';
import { FIXTURE_SIZES, readFixture } from '../fixtures';
import { hasPoppler, inkRatio, inspectPdf, popplerPageSizes, popplerRenderGray, type InspectedPage } from '../helpers/pdf-inspect';

const poppler = hasPoppler();

async function load(name: string): Promise<{ bytes: Uint8Array; info: SourceDocumentInfo; pages: PageDescriptor[] }> {
  const bytes = readFixture(name);
  const info = await analyzePdf(bytes);
  return { bytes, info, pages: createInitialPages(info) };
}

async function exportAndInspect(bytes: Uint8Array, info: SourceDocumentInfo, pages: PageDescriptor[]) {
  const out = await buildPdf({ sourceBytes: bytes, pages });
  await verifyPdf(
    out,
    pages.map((p) => getPageSize(p, info)),
  );
  const inspected = await inspectPdf(out);
  if (poppler) {
    // An independent parser must agree on the page count and sizes.
    const sizes = popplerPageSizes(out);
    expect(sizes).toHaveLength(pages.length);
    sizes.forEach((s, i) => {
      expect(s.width).toBeCloseTo(inspected[i]!.width, 0);
      expect(s.height).toBeCloseTo(inspected[i]!.height, 0);
    });
  }
  return { out, inspected };
}

const labels = (pages: InspectedPage[]) => pages.map((p) => p.label);

/** Each text item must land where the placement math says (visual, top-left coordinates). */
function expectContentMapped(before: InspectedPage, after: InspectedPage, spec: ResizeSpec) {
  const placement = computePlacement(before, spec, spec.fit, spec.margin);
  expect(after.texts.length).toBe(before.texts.length);
  before.texts.forEach((t, i) => {
    const a = after.texts[i]!;
    expect(a.str).toBe(t.str);
    expect(a.x).toBeCloseTo(placement.offsetX + placement.scale * t.x, 1);
    expect(a.y).toBeCloseTo(placement.offsetY + placement.scale * t.y, 1);
  });
}

describe('buildPdf', () => {
  it('exports an unedited document with identical order and sizes', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const { out, inspected } = await exportAndInspect(bytes, info, pages);
    expect(labels(inspected)).toEqual(['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5', 'Page 6']);
    Object.values(FIXTURE_SIZES).forEach((size, i) => {
      expect(inspected[i]!.width).toBeCloseTo(size.width, 1);
      expect(inspected[i]!.height).toBeCloseTo(size.height, 1);
    });
    const doc = await PDFDocument.load(out, { updateMetadata: false });
    expect(doc.getTitle()).toBe('Multi-size fixture');
    expect(doc.getProducer()).toBe(PRODUCER);
  });

  it('excludes deleted pages and preserves the order of the rest', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const edited = deletePages(pages, [pages[1]!.id, pages[4]!.id]);
    const { inspected } = await exportAndInspect(bytes, info, edited);
    expect(labels(inspected)).toEqual(['Page 1', 'Page 3', 'Page 4', 'Page 6']);
    expect(inspected[2]!.width).toBeCloseTo(FIXTURE_SIZES.A5.width, 1);
  });

  it('includes inserted blank pages at the right positions and sizes', async () => {
    const { bytes, info, pages } = await load('three-pages.pdf');
    let edited = insertBlankPages(pages, { position: { type: 'start' }, count: 1, width: 612, height: 792 }).pages;
    edited = insertBlankPages(edited, { position: { type: 'after', index: 2 }, count: 2, width: 842, height: 595 }).pages;
    edited = insertBlankPages(edited, { position: { type: 'end' }, count: 1, width: 300, height: 500 }).pages;
    const { inspected } = await exportAndInspect(bytes, info, edited);
    expect(labels(inspected)).toEqual([null, 'Page 1', 'Page 2', null, null, 'Page 3', null]);
    expect(inspected[0]).toMatchObject({ width: 612, height: 792 });
    expect(inspected[3]).toMatchObject({ width: 842, height: 595 });
    expect(inspected[6]).toMatchObject({ width: 300, height: 500 });
    expect(inspected[3]!.texts).toHaveLength(0);
  });

  it('resizes with proportional scaling, centering and no clipping (Legal → Letter)', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const original = await inspectPdf(bytes);
    const spec: ResizeSpec = { width: 612, height: 792, fit: 'fit', margin: 0 };
    const edited = resizePages(pages, [pages[4]!.id], spec);
    const { inspected } = await exportAndInspect(bytes, info, edited);
    expect(inspected[4]).toMatchObject({ width: 612, height: 792 });
    expectContentMapped(original[4]!, inspected[4]!, spec);
    // Other pages untouched.
    expect(inspected[3]!.texts).toEqual(original[3]!.texts);
  });

  it('scales small pages up to a larger size with margins (A5 → A3)', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const original = await inspectPdf(bytes);
    const spec: ResizeSpec = { width: 841.89, height: 1190.55, fit: 'fit', margin: 36 };
    const { inspected } = await exportAndInspect(bytes, info, resizePages(pages, [pages[3]!.id], spec));
    expect(inspected[3]!.width).toBeCloseTo(841.89, 1);
    expectContentMapped(original[3]!, inspected[3]!, spec);
  });

  it('keeps the original scale and centers content in "none" mode', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const original = await inspectPdf(bytes);
    const spec: ResizeSpec = { width: 800, height: 1100, fit: 'none', margin: 0 };
    const { inspected } = await exportAndInspect(bytes, info, resizePages(pages, [pages[1]!.id], spec));
    expectContentMapped(original[1]!, inspected[1]!, spec);
  });

  it('resizes every page of a mixed-size document to A4', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const original = await inspectPdf(bytes);
    const spec: ResizeSpec = { width: FIXTURE_SIZES.A4.width, height: FIXTURE_SIZES.A4.height, fit: 'fit', margin: 0 };
    const { inspected } = await exportAndInspect(bytes, info, resizePages(pages, pages.map((p) => p.id), spec));
    inspected.forEach((p, i) => {
      expect(p.width).toBeCloseTo(spec.width, 1);
      expect(p.height).toBeCloseTo(spec.height, 1);
      expectContentMapped(original[i]!, p, spec);
    });
  });

  it('handles rotated pages (visual size and placement)', async () => {
    const { bytes, info, pages } = await load('rotated-cropped.pdf');
    const original = await inspectPdf(bytes);
    expect(original[0]!.rotation).toBe(90);
    const spec: ResizeSpec = { width: 612, height: 792, fit: 'fit', margin: 0 };
    const { inspected } = await exportAndInspect(bytes, info, resizePages(pages, [pages[0]!.id], spec));
    expect(inspected[0]).toMatchObject({ rotation: 90 });
    expect(inspected[0]!.width).toBeCloseTo(612, 1);
    expect(inspected[0]!.height).toBeCloseTo(792, 1);
    expectContentMapped(original[0]!, inspected[0]!, spec);
  });

  it('honors the CropBox and keeps content outside it hidden after resizing', async () => {
    const { bytes, info, pages } = await load('rotated-cropped.pdf');
    const original = await inspectPdf(bytes);
    const spec: ResizeSpec = { width: 1000, height: 600, fit: 'fit', margin: 0 };
    const { out, inspected } = await exportAndInspect(bytes, info, resizePages(pages, [pages[1]!.id], spec));
    expect(inspected[1]).toMatchObject({ width: 1000, height: 600 });
    const center = (p: InspectedPage) => p.texts.find((t) => t.str === 'CENTER')!;
    const placement = computePlacement(original[1]!, spec, 'fit');
    expect(center(inspected[1]!).x).toBeCloseTo(placement.offsetX + placement.scale * center(original[1]!).x, 1);
    expect(center(inspected[1]!).y).toBeCloseTo(placement.offsetY + placement.scale * center(original[1]!).y, 1);
    if (poppler) {
      const img = popplerRenderGray(out, 2);
      expect(img.width).toBe(1000);
      // "HIDDE" lies outside the original CropBox (only its final "N" is inside it); without the clip it would appear at x≈205–290.
      expect(inkRatio(img, 200, 262, 88, 40)).toBe(0);
      // Positive control: the "CENTER" label is rendered in the middle.
      expect(inkRatio(img, 460, 285, 80, 25)).toBeGreaterThan(0.02);
    }
  });

  it('transforms annotation rectangles with the content', async () => {
    const { bytes, info, pages } = await load('annotated.pdf');
    const spec: ResizeSpec = { width: 306, height: 396, fit: 'fit', margin: 0 };
    const { inspected } = await exportAndInspect(bytes, info, resizePages(pages, [pages[0]!.id], spec));
    const link = inspected[0]!.annotations.find((a) => a.subtype === 'Link');
    expect(link?.rect.map((n) => Math.round(n))).toEqual([50, 50, 150, 75]);
    expect(inspected[1]!.annotations).toHaveLength(0);
  });

  it('exports large documents efficiently and shares resources between pages', async () => {
    const { bytes, info, pages } = await load('large-300-pages.pdf');
    const edited = deletePages(pages, pages.filter((_, i) => i % 2 === 1).map((p) => p.id));
    const started = performance.now();
    const out = await buildPdf({ sourceBytes: bytes, pages: edited });
    expect(performance.now() - started).toBeLessThan(10_000);
    await verifyPdf(out, edited.map((p) => getPageSize(p, info)));
    expect(out.length).toBeLessThan(bytes.length); // fonts not duplicated per page
    const inspected = await inspectPdf(out);
    expect(inspected).toHaveLength(150);
    expect(inspected[149]!.label).toBe('Page 299');
  });

  it('supports documents made only of blank pages and validates inputs', async () => {
    const blank = insertBlankPages([], { position: { type: 'start' }, count: 2, width: 200, height: 300 }).pages;
    const out = await buildPdf({ sourceBytes: null, pages: blank });
    expect(await inspectPdf(out)).toHaveLength(2);
    const { pages } = await load('three-pages.pdf');
    await expect(buildPdf({ sourceBytes: null, pages })).rejects.toBeInstanceOf(PdfError);
    await expect(buildPdf({ sourceBytes: null, pages: [] })).rejects.toBeInstanceOf(PdfError);
  });

  it('never modifies the original bytes', async () => {
    const { bytes, info, pages } = await load('multi-size.pdf');
    const copy = bytes.slice();
    await buildPdf({ sourceBytes: bytes, pages: resizePages(deletePages(pages, [pages[0]!.id]), [pages[1]!.id], { width: 300, height: 300, fit: 'fit', margin: 0 }) });
    expect(bytes).toEqual(copy);
    expect(info.pageCount).toBe(6);
  });
});

describe('verifyPdf', () => {
  it('detects page count and size mismatches', async () => {
    const bytes = readFixture('three-pages.pdf');
    await expect(verifyPdf(bytes, [FIXTURE_SIZES.A4])).rejects.toThrow(/expected 1 pages/);
    await expect(verifyPdf(bytes, [FIXTURE_SIZES.A4, FIXTURE_SIZES.A4, FIXTURE_SIZES.Letter])).rejects.toThrow(/page 3/);
    await expect(verifyPdf(new Uint8Array([1, 2, 3]), [])).rejects.toBeInstanceOf(PdfError);
  });
});
