import { PDFDocument } from 'pdf-lib';
import type { SourceDocumentInfo, SourcePageInfo } from '@/types/document';
import { PdfError, isOutOfMemoryError } from './errors';
import { visualSize } from './geometry';
import { readRotation, readVisibleBox } from './pdf-structure';

/** Checks the `%PDF-` signature (allowed anywhere in the first 1 KiB, as readers do). */
export function hasPdfSignature(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) {
      return true;
    }
  }
  return false;
}

export async function loadEditablePdf(bytes: Uint8Array): Promise<PDFDocument> {
  if (bytes.length === 0) throw new PdfError('empty-file', 'The file is empty.');
  if (!hasPdfSignature(bytes)) throw new PdfError('not-pdf', 'This file is not a PDF document.');
  let doc: PDFDocument;
  try {
    // Load even if encrypted, so encryption can be reported precisely below
    // (pdf-lib's own error classes don't survive `instanceof` checks).
    doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  } catch (error) {
    if (isOutOfMemoryError(error)) {
      throw new PdfError('out-of-memory', 'Your browser ran out of memory while reading this PDF.', { cause: error });
    }
    throw new PdfError('corrupted', 'This PDF is damaged or uses a structure that cannot be read.', { cause: error });
  }
  if (doc.isEncrypted) {
    // pdf-lib cannot decrypt; editing would produce unreadable output.
    throw new PdfError(
      'encrypted',
      'This PDF is password-protected or encrypted. Remove the protection in the application that created it, then open it again.',
    );
  }
  return doc;
}

/** Reads page count, geometry and metadata needed by the editor. */
export async function analyzePdf(bytes: Uint8Array): Promise<SourceDocumentInfo> {
  const doc = await loadEditablePdf(bytes);
  let pages: SourcePageInfo[];
  try {
    pages = doc.getPages().map((page, index) => {
      const box = readVisibleBox(page);
      const rotation = readRotation(page);
      return { index, box, rotation, ...visualSize(box, rotation) };
    });
  } catch (error) {
    throw new PdfError('unsupported', 'This PDF has a page structure that cannot be edited.', { cause: error });
  }
  if (pages.length === 0) throw new PdfError('corrupted', 'This PDF does not contain any pages.');
  let title: string | undefined;
  try {
    title = doc.getTitle() || undefined;
  } catch {
    title = undefined;
  }
  return { pageCount: pages.length, pages, title };
}
