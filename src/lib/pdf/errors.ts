export type PdfErrorCode =
  | 'not-pdf'
  | 'empty-file'
  | 'encrypted'
  | 'corrupted'
  | 'unsupported'
  | 'too-large'
  | 'out-of-memory'
  | 'export-failed'
  | 'unknown';

/** Error with a user-facing message and a machine-readable code. */
export class PdfError extends Error {
  readonly code: PdfErrorCode;
  constructor(code: PdfErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PdfError';
    this.code = code;
  }
}

export function isOutOfMemoryError(error: unknown): boolean {
  if (error instanceof RangeError) return /allocation|memory|array buffer|invalid array length/i.test(error.message);
  return error instanceof Error && /out of memory/i.test(error.message);
}

export function describeError(error: unknown): string {
  if (error instanceof PdfError) return error.message;
  if (isOutOfMemoryError(error)) {
    return 'Your browser ran out of memory while processing this PDF. Close other tabs or try a smaller document.';
  }
  if (error instanceof Error && error.message) return error.message;
  return 'An unexpected error occurred.';
}

/** Serializable form, used to pass errors across the worker boundary. */
export interface SerializedError {
  code: PdfErrorCode;
  message: string;
}

export function serializeError(error: unknown): SerializedError {
  if (error instanceof PdfError) return { code: error.code, message: error.message };
  if (isOutOfMemoryError(error)) return { code: 'out-of-memory', message: describeError(error) };
  return { code: 'unknown', message: describeError(error) };
}

export function deserializeError(error: SerializedError): PdfError {
  return new PdfError(error.code, error.message);
}
