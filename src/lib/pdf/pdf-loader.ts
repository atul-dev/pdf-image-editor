/**
 * Opens a local File: reads it into memory, parses it with pdf-lib (in a
 * worker) to obtain the editable structure, and opens it with PDF.js for
 * rendering. Nothing leaves the browser.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SourceDocumentInfo } from '@/types/document';
import { PdfError, isOutOfMemoryError } from './errors';
import { getPdfjs, pdfjsAssetBase } from './pdfjs';
import { analyzeInBackground } from './pdf-worker-client';

/** Files above this size are refused: browsers can't reliably hold several copies of them in memory. */
export const MAX_FILE_BYTES = 1024 * 1024 * 1024;
/** Files above this size trigger a "this may be slow" warning. */
export const LARGE_FILE_BYTES = 150 * 1024 * 1024;

export interface LoadedPdf {
  bytes: Uint8Array;
  info: SourceDocumentInfo;
  renderDoc: PDFDocumentProxy;
}

export function looksLikePdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name) || file.type === '';
}

export async function readFileBytes(file: File): Promise<Uint8Array> {
  if (file.size === 0) throw new PdfError('empty-file', 'The selected file is empty.');
  if (file.size > MAX_FILE_BYTES) {
    throw new PdfError('too-large', 'This file is larger than 1 GB, which exceeds what the browser can process safely.');
  }
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    if (isOutOfMemoryError(error)) {
      throw new PdfError('out-of-memory', 'Your browser does not have enough memory to open this file.', { cause: error });
    }
    throw new PdfError('unknown', 'The file could not be read. It may have been moved or deleted.', { cause: error });
  }
}

export async function openForRendering(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await getPdfjs();
  const base = pdfjsAssetBase();
  const task = pdfjs.getDocument({
    // PDF.js transfers the buffer it receives to its worker, so give it a copy.
    data: bytes.slice(),
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: 0,
  });
  task.onPassword = () => {
    void task.destroy();
  };
  try {
    return await task.promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'PasswordException') {
      throw new PdfError('encrypted', 'This PDF is password-protected. Password-protected PDFs are not supported.', {
        cause: error,
      });
    }
    if (name === 'InvalidPDFException') {
      throw new PdfError('corrupted', 'This PDF is damaged and cannot be displayed.', { cause: error });
    }
    if (isOutOfMemoryError(error)) {
      throw new PdfError('out-of-memory', 'Your browser ran out of memory while opening this PDF.', { cause: error });
    }
    throw new PdfError('corrupted', 'This PDF could not be displayed.', { cause: error });
  }
}

export async function loadPdf(file: File): Promise<LoadedPdf> {
  const bytes = await readFileBytes(file);
  // pdf-lib parse first: it detects encryption and unsupported structures early.
  const info = await analyzeInBackground(bytes);
  const renderDoc = await openForRendering(bytes);
  if (renderDoc.numPages !== info.pageCount) {
    await renderDoc.destroy();
    throw new PdfError(
      'unsupported',
      `This PDF has an inconsistent internal structure (${info.pageCount} vs ${renderDoc.numPages} pages) and cannot be edited safely.`,
    );
  }
  return { bytes, info, renderDoc };
}
