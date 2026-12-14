/**
 * Builds the output PDF from the original bytes and the edited page list.
 *
 * - The original bytes are parsed into a fresh pdf-lib document and never
 *   modified; pages are *copied* into a new output document.
 * - Blank pages are created at their requested size.
 * - Resized pages keep their original content, resources and annotations.
 *   Their content stream is wrapped in a transformation (`cm`) that scales and
 *   centers it on the new page, and clipped to the original visible area so
 *   nothing that was hidden outside the old CropBox becomes visible.
 *   Annotation rectangles are transformed with the same matrix.
 *
 * This module has no DOM dependencies: it runs inside a Web Worker, on the
 * main thread as a fallback, and in Node for tests.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  clip,
  concatTransformationMatrix,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  type PDFObject,
  type PDFPage,
} from 'pdf-lib';
import type { PageDescriptor, ResizeSpec, Size } from '@/types/document';
import { PdfError, isOutOfMemoryError } from './errors';
import { computePlacement, visualSize } from './geometry';
import { loadEditablePdf } from './pdf-analyzer';
import { readRotation, readVisibleBox } from './pdf-structure';

export interface ExportRequest {
  /** Original file bytes. Required if any page references the original. */
  sourceBytes: Uint8Array | null;
  pages: readonly PageDescriptor[];
  title?: string;
}

export const PRODUCER = 'Offline PDF Editor (pdf-lib)';

type Matrix = [number, number, number, number, number, number];

export async function buildPdf(request: ExportRequest): Promise<Uint8Array> {
  const { pages, sourceBytes } = request;
  if (pages.length === 0) throw new PdfError('export-failed', 'Cannot export a document without pages.');

  try {
    const out = await PDFDocument.create({ updateMetadata: false });
    const sourceDescriptors = pages.filter((p) => p.kind === 'source');
    const copied = new Map<string, PDFPage>();

    if (sourceDescriptors.length > 0) {
      if (!sourceBytes) throw new PdfError('export-failed', 'The original document data is missing.');
      const src = await loadEditablePdf(sourceBytes);
      const srcCount = src.getPageCount();
      for (const d of sourceDescriptors) {
        if (d.sourceIndex < 0 || d.sourceIndex >= srcCount) {
          throw new PdfError('export-failed', `Page ${d.sourceIndex + 1} does not exist in the original document.`);
        }
      }
      // A single copyPages call shares fonts/images between pages instead of duplicating them.
      const copies = await out.copyPages(
        src,
        sourceDescriptors.map((d) => d.sourceIndex),
      );
      sourceDescriptors.forEach((d, i) => copied.set(d.id, copies[i]!));
      copyMetadata(src, out);
    }

    if (request.title) out.setTitle(request.title);
    out.setProducer(PRODUCER);
    out.setCreator(PRODUCER);
    out.setModificationDate(new Date());

    for (const descriptor of pages) {
      if (descriptor.kind === 'blank') {
        out.addPage([descriptor.width, descriptor.height]);
        continue;
      }
      const page = copied.get(descriptor.id)!;
      if (descriptor.resize) applyResize(page, descriptor.resize);
      out.addPage(page);
    }

    return await out.save({ useObjectStreams: true, addDefaultPage: false });
  } catch (error) {
    if (error instanceof PdfError) throw error;
    if (isOutOfMemoryError(error)) {
      throw new PdfError('out-of-memory', 'Your browser ran out of memory while creating the PDF. Try closing other tabs.', {
        cause: error,
      });
    }
    throw new PdfError(
      'export-failed',
      `The PDF could not be created: ${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }
}

function copyMetadata(src: PDFDocument, out: PDFDocument): void {
  const safe = <T>(fn: () => T): T | undefined => {
    try {
      return fn();
    } catch {
      return undefined;
    }
  };
  const title = safe(() => src.getTitle());
  const author = safe(() => src.getAuthor());
  const subject = safe(() => src.getSubject());
  const keywords = safe(() => src.getKeywords());
  const created = safe(() => src.getCreationDate());
  if (title) out.setTitle(title);
  if (author) out.setAuthor(author);
  if (subject) out.setSubject(subject);
  if (keywords) out.setKeywords([keywords]);
  if (created) out.setCreationDate(created);
}

/** Computes the content transform for a resized page, in unrotated user space. */
export function computeResizeTransform(
  box: { x: number; y: number; width: number; height: number },
  rotation: 0 | 90 | 180 | 270,
  spec: ResizeSpec,
): { matrix: Matrix; mediaBox: Size } {
  const target: Size = { width: spec.width, height: spec.height };
  const { scale } = computePlacement(visualSize(box, rotation), target, spec.fit, spec.margin);
  // The page keeps its /Rotate, so the unrotated MediaBox has swapped sides for 90/270.
  const mediaBox: Size = rotation % 180 === 0 ? target : { width: target.height, height: target.width };
  const dx = (mediaBox.width - box.width * scale) / 2;
  const dy = (mediaBox.height - box.height * scale) / 2;
  return { matrix: [scale, 0, 0, scale, dx - scale * box.x, dy - scale * box.y], mediaBox };
}

export function applyResize(page: PDFPage, spec: ResizeSpec): void {
  const context = page.doc.context;
  const box = readVisibleBox(page);
  const rotation = readRotation(page);
  const { matrix, mediaBox } = computeResizeTransform(box, rotation, spec);

  const start = context.register(
    context.contentStream([
      pushGraphicsState(),
      concatTransformationMatrix(...matrix),
      // Clip to the original visible area so content hidden outside the old CropBox stays hidden.
      rectangle(box.x, box.y, box.width, box.height),
      clip(),
      endPath(),
    ]),
  );
  const end = context.register(context.contentStream([popGraphicsState()]));

  // Build a fresh, direct Contents array so no shared array is mutated.
  const existing = collectContentRefs(page);
  page.node.set(PDFName.of('Contents'), context.obj([start, ...existing, end]));

  page.setMediaBox(0, 0, mediaBox.width, mediaBox.height);
  page.setCropBox(0, 0, mediaBox.width, mediaBox.height);
  for (const name of ['BleedBox', 'TrimBox', 'ArtBox', 'Thumb']) page.node.delete(PDFName.of(name));

  transformAnnotations(page, matrix);
}

function collectContentRefs(page: PDFPage): PDFObject[] {
  const context = page.doc.context;
  const raw = page.node.get(PDFName.of('Contents'));
  if (!raw) return [];
  const resolved = context.lookup(raw);
  if (resolved instanceof PDFArray) {
    return resolved
      .asArray()
      .map((item) => (item instanceof PDFRef ? item : context.register(context.lookup(item) as PDFStream)));
  }
  if (resolved instanceof PDFStream) return [raw instanceof PDFRef ? raw : context.register(resolved)];
  return [];
}

const transformPoint = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[4], m[3] * y + m[5]];

function transformAnnotations(page: PDFPage, m: Matrix): void {
  const context = page.doc.context;
  const annots = context.lookup(page.node.get(PDFName.of('Annots')));
  if (!(annots instanceof PDFArray)) return;
  const seen = new Set<PDFDict>();
  for (const item of annots.asArray()) {
    const annot = context.lookup(item);
    if (!(annot instanceof PDFDict) || seen.has(annot)) continue;
    seen.add(annot);
    transformRectEntry(annot, 'Rect', m);
    for (const key of ['QuadPoints', 'Vertices', 'L', 'CL']) transformPointArray(annot, key, m);
    const ink = context.lookup(annot.get(PDFName.of('InkList')));
    if (ink instanceof PDFArray) {
      annot.set(PDFName.of('InkList'), context.obj(ink.asArray().map((path) => transformNumbers(context.lookup(path), m) ?? [])));
    }
  }
}

function numbersOf(value: PDFObject | undefined): number[] | null {
  if (!(value instanceof PDFArray)) return null;
  const out: number[] = [];
  for (const v of value.asArray()) {
    if (!(v instanceof PDFNumber)) return null;
    out.push(v.asNumber());
  }
  return out;
}

function transformNumbers(value: PDFObject | undefined, m: Matrix): number[] | null {
  const nums = numbersOf(value);
  if (!nums || nums.length % 2 !== 0) return null;
  const out: number[] = [];
  for (let i = 0; i < nums.length; i += 2) out.push(...transformPoint(m, nums[i]!, nums[i + 1]!));
  return out;
}

function transformPointArray(annot: PDFDict, key: string, m: Matrix): void {
  const value = annot.context.lookup(annot.get(PDFName.of(key)));
  const transformed = transformNumbers(value, m);
  if (transformed) annot.set(PDFName.of(key), annot.context.obj(transformed));
}

function transformRectEntry(annot: PDFDict, key: string, m: Matrix): void {
  const nums = numbersOf(annot.context.lookup(annot.get(PDFName.of(key))));
  if (!nums || nums.length !== 4) return;
  const [x1, y1] = transformPoint(m, nums[0]!, nums[1]!);
  const [x2, y2] = transformPoint(m, nums[2]!, nums[3]!);
  annot.set(PDFName.of(key), annot.context.obj([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]));
}

/** Re-opens the generated file and checks page count and page sizes. */
export async function verifyPdf(bytes: Uint8Array, expected: readonly Size[]): Promise<void> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    throw new PdfError('export-failed', 'The generated PDF failed validation and was not saved.', { cause: error });
  }
  const pages = doc.getPages();
  if (pages.length !== expected.length) {
    throw new PdfError('export-failed', `Validation failed: expected ${expected.length} pages, found ${pages.length}.`);
  }
  pages.forEach((page, i) => {
    const size = visualSize(readVisibleBox(page), readRotation(page));
    const want = expected[i]!;
    if (Math.abs(size.width - want.width) > 0.5 || Math.abs(size.height - want.height) > 0.5) {
      throw new PdfError('export-failed', `Validation failed: page ${i + 1} has an unexpected size.`);
    }
  });
}
