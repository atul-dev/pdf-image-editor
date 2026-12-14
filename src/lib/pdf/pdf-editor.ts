/**
 * Pure, synchronous document operations on the page-descriptor list.
 * They never touch PDF bytes; the exporter turns the final list into a PDF.
 * All functions return new arrays and leave their inputs untouched.
 */
import type {
  BlankPageDescriptor,
  InsertPosition,
  PageDescriptor,
  ResizeSpec,
  SourceDocumentInfo,
  SourcePageDescriptor,
} from '@/types/document';
import { isValidPageLength } from '@/utils/units';
import { clampMargin } from './geometry';

export class EditorOperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditorOperationError';
  }
}

let idCounter = 0;
/** Unique, stable page ids (never reused within a session). */
export function createPageId(prefix = 'p'): string {
  idCounter += 1;
  return `${prefix}${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createInitialPages(info: SourceDocumentInfo): SourcePageDescriptor[] {
  return info.pages.map((p) => ({ id: createPageId('s'), kind: 'source', sourceIndex: p.index, resize: null }));
}

/** Removes the pages with the given ids. Refuses to produce an empty document. */
export function deletePages(pages: readonly PageDescriptor[], ids: Iterable<string>): PageDescriptor[] {
  const toDelete = new Set(ids);
  if (toDelete.size === 0) throw new EditorOperationError('No pages selected for deletion.');
  const remaining = pages.filter((p) => !toDelete.has(p.id));
  if (remaining.length === pages.length) throw new EditorOperationError('The selected pages are not part of the document.');
  if (remaining.length === 0) {
    throw new EditorOperationError('A PDF must contain at least one page. Keep at least one page or add a blank page first.');
  }
  return remaining;
}

export interface BlankPageOptions {
  position: InsertPosition;
  count: number;
  width: number;
  height: number;
}

export const MAX_BLANK_PAGES_PER_INSERT = 500;

export function validatePageSize(width: number, height: number): void {
  if (!isValidPageLength(width) || !isValidPageLength(height)) {
    throw new EditorOperationError('Page dimensions must be between 3 pt (~1 mm) and 14400 pt (200 in).');
  }
}

export function resolveInsertIndex(position: InsertPosition, length: number): number {
  switch (position.type) {
    case 'start':
      return 0;
    case 'end':
      return length;
    case 'after':
      return clampIndex(position.index + 1, length);
    case 'before':
      return clampIndex(position.index, length);
  }
}

function clampIndex(i: number, length: number): number {
  if (!Number.isInteger(i)) throw new EditorOperationError('Invalid insert position.');
  return Math.max(0, Math.min(length, i));
}

export function insertBlankPages(
  pages: readonly PageDescriptor[],
  options: BlankPageOptions,
): { pages: PageDescriptor[]; insertedIds: string[] } {
  const { count, width, height } = options;
  if (!Number.isInteger(count) || count < 1 || count > MAX_BLANK_PAGES_PER_INSERT) {
    throw new EditorOperationError(`You can add between 1 and ${MAX_BLANK_PAGES_PER_INSERT} pages at a time.`);
  }
  validatePageSize(width, height);
  const at = resolveInsertIndex(options.position, pages.length);
  const blanks: BlankPageDescriptor[] = Array.from({ length: count }, () => ({
    id: createPageId('b'),
    kind: 'blank',
    width,
    height,
  }));
  return {
    pages: [...pages.slice(0, at), ...blanks, ...pages.slice(at)],
    insertedIds: blanks.map((b) => b.id),
  };
}

/**
 * Applies a resize to the given pages. Resizes of original pages are stored
 * as a spec relative to the *original* page, so resizing twice never
 * compounds scaling losses. Blank pages simply get the new dimensions.
 */
export function resizePages(pages: readonly PageDescriptor[], ids: Iterable<string>, spec: ResizeSpec): PageDescriptor[] {
  const target = new Set(ids);
  if (target.size === 0) throw new EditorOperationError('No pages selected to resize.');
  validatePageSize(spec.width, spec.height);
  const normalized: ResizeSpec = {
    width: spec.width,
    height: spec.height,
    fit: spec.fit,
    margin: spec.fit === 'fit' ? clampMargin(spec.margin, spec) : 0,
  };
  let changed = 0;
  const result = pages.map((p): PageDescriptor => {
    if (!target.has(p.id)) return p;
    changed += 1;
    if (p.kind === 'blank') return { ...p, width: normalized.width, height: normalized.height };
    return { ...p, resize: { ...normalized } };
  });
  if (changed === 0) throw new EditorOperationError('The selected pages are not part of the document.');
  return result;
}

/** Restores original pages to their original size (blank pages are unaffected). */
export function resetPageSizes(pages: readonly PageDescriptor[], ids: Iterable<string>): PageDescriptor[] {
  const target = new Set(ids);
  return pages.map((p) => (target.has(p.id) && p.kind === 'source' && p.resize ? { ...p, resize: null } : p));
}

export function indexOfPage(pages: readonly PageDescriptor[], id: string | null): number {
  if (!id) return -1;
  return pages.findIndex((p) => p.id === id);
}
