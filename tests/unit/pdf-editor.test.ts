import { describe, expect, it } from 'vitest';
import type { PageDescriptor, SourceDocumentInfo } from '@/types/document';
import {
  EditorOperationError,
  createInitialPages,
  deletePages,
  insertBlankPages,
  resetPageSizes,
  resizePages,
  resolveInsertIndex,
} from '@/lib/pdf/pdf-editor';

const info: SourceDocumentInfo = {
  pageCount: 5,
  pages: Array.from({ length: 5 }, (_, index) => ({
    index,
    box: { x: 0, y: 0, width: 612, height: 792 },
    rotation: 0 as const,
    width: 612,
    height: 792,
  })),
};

const order = (pages: PageDescriptor[]) => pages.map((p) => (p.kind === 'source' ? `s${p.sourceIndex}` : 'blank'));

describe('deletePages', () => {
  it('removes a single page and preserves the order of the rest', () => {
    const pages = createInitialPages(info);
    const result = deletePages(pages, [pages[1]!.id]);
    expect(order(result)).toEqual(['s0', 's2', 's3', 's4']);
    expect(pages).toHaveLength(5); // input untouched
  });

  it('removes multiple non-contiguous pages', () => {
    const pages = createInitialPages(info);
    expect(order(deletePages(pages, [pages[0]!.id, pages[2]!.id, pages[4]!.id]))).toEqual(['s1', 's3']);
  });

  it('refuses to delete every page', () => {
    const pages = createInitialPages(info);
    expect(() => deletePages(pages, pages.map((p) => p.id))).toThrow(EditorOperationError);
    expect(() => deletePages(pages, pages.map((p) => p.id))).toThrow(/at least one page/);
  });

  it('rejects empty and unknown selections', () => {
    const pages = createInitialPages(info);
    expect(() => deletePages(pages, [])).toThrow(EditorOperationError);
    expect(() => deletePages(pages, ['nope'])).toThrow(EditorOperationError);
  });
});

describe('insertBlankPages', () => {
  const size = { width: 595.28, height: 841.89 };

  it('inserts at the beginning, after an index, before an index and at the end', () => {
    const pages = createInitialPages(info);
    expect(order(insertBlankPages(pages, { position: { type: 'start' }, count: 1, ...size }).pages)).toEqual([
      'blank', 's0', 's1', 's2', 's3', 's4',
    ]);
    expect(order(insertBlankPages(pages, { position: { type: 'after', index: 1 }, count: 1, ...size }).pages)).toEqual([
      's0', 's1', 'blank', 's2', 's3', 's4',
    ]);
    expect(order(insertBlankPages(pages, { position: { type: 'before', index: 1 }, count: 1, ...size }).pages)).toEqual([
      's0', 'blank', 's1', 's2', 's3', 's4',
    ]);
    expect(order(insertBlankPages(pages, { position: { type: 'end' }, count: 1, ...size }).pages)).toEqual([
      's0', 's1', 's2', 's3', 's4', 'blank',
    ]);
  });

  it('inserts multiple pages with unique ids and the requested size', () => {
    const pages = createInitialPages(info);
    const { pages: result, insertedIds } = insertBlankPages(pages, { position: { type: 'after', index: 4 }, count: 3, width: 300, height: 400 });
    expect(insertedIds).toHaveLength(3);
    expect(new Set(result.map((p) => p.id)).size).toBe(result.length);
    for (const p of result.slice(5)) expect(p).toMatchObject({ kind: 'blank', width: 300, height: 400 });
  });

  it('validates count and dimensions', () => {
    const pages = createInitialPages(info);
    expect(() => insertBlankPages(pages, { position: { type: 'end' }, count: 0, ...size })).toThrow(EditorOperationError);
    expect(() => insertBlankPages(pages, { position: { type: 'end' }, count: 1.5, ...size })).toThrow(EditorOperationError);
    expect(() => insertBlankPages(pages, { position: { type: 'end' }, count: 1, width: 1, height: 100 })).toThrow(EditorOperationError);
    expect(() => insertBlankPages(pages, { position: { type: 'end' }, count: 1, width: Number.NaN, height: 100 })).toThrow();
  });

  it('clamps out-of-range indices', () => {
    expect(resolveInsertIndex({ type: 'after', index: 99 }, 5)).toBe(5);
    expect(resolveInsertIndex({ type: 'before', index: -3 }, 5)).toBe(0);
  });
});

describe('resizePages', () => {
  it('stores a resize spec on original pages and dimensions on blank pages', () => {
    const pages = createInitialPages(info);
    const { pages: withBlank, insertedIds } = insertBlankPages(pages, { position: { type: 'end' }, count: 1, width: 100, height: 100 });
    const spec = { width: 842, height: 595, fit: 'fit' as const, margin: 10 };
    const result = resizePages(withBlank, [withBlank[0]!.id, insertedIds[0]!], spec);
    expect(result[0]).toMatchObject({ kind: 'source', resize: spec });
    expect(result[5]).toMatchObject({ kind: 'blank', width: 842, height: 595 });
    expect(result[1]).toBe(withBlank[1]); // untouched pages keep identity (cheap history)
  });

  it('replaces rather than compounds a previous resize', () => {
    const pages = createInitialPages(info);
    const once = resizePages(pages, [pages[0]!.id], { width: 300, height: 300, fit: 'fit', margin: 0 });
    const twice = resizePages(once, [pages[0]!.id], { width: 500, height: 500, fit: 'none', margin: 20 });
    expect(twice[0]).toMatchObject({ resize: { width: 500, height: 500, fit: 'none', margin: 0 } });
  });

  it('validates sizes and can restore the original size', () => {
    const pages = createInitialPages(info);
    expect(() => resizePages(pages, [pages[0]!.id], { width: 0, height: 10, fit: 'fit', margin: 0 })).toThrow(EditorOperationError);
    expect(() => resizePages(pages, [], { width: 100, height: 100, fit: 'fit', margin: 0 })).toThrow(EditorOperationError);
    const resized = resizePages(pages, [pages[0]!.id], { width: 300, height: 300, fit: 'fit', margin: 0 });
    expect(resetPageSizes(resized, [pages[0]!.id])[0]).toMatchObject({ resize: null });
  });
});
