import { beforeEach, describe, expect, it } from 'vitest';
import type { PageDescriptor, SourceDocumentInfo } from '@/types/document';
import { createInitialPages } from '@/lib/pdf/pdf-editor';
import { HISTORY_LIMIT, resetEditorStore, selectCanRedo, selectCanUndo, selectIsDirty, useEditorStore } from '@/store/editor-store';

const info: SourceDocumentInfo = {
  pageCount: 4,
  pages: Array.from({ length: 4 }, (_, index) => ({
    index,
    box: { x: 0, y: 0, width: 612, height: 792 },
    rotation: 0 as const,
    width: 612,
    height: 792,
  })),
};

const order = () => useEditorStore.getState().pages.map((p: PageDescriptor) => (p.kind === 'source' ? `s${p.sourceIndex}` : 'blank'));
const ids = () => useEditorStore.getState().pages.map((p) => p.id);
const store = () => useEditorStore.getState();

beforeEach(() => {
  resetEditorStore();
  const pages = createInitialPages(info);
  useEditorStore.setState({ status: 'ready', sourceInfo: info, pages, currentPageId: pages[0]!.id });
});

describe('selection', () => {
  it('supports single, toggle and range selection in document order', () => {
    const [a, b, c, d] = ids();
    store().selectPage(c!);
    expect(store().selection).toEqual([c]);
    store().selectPage(a!, { toggle: true });
    expect(store().selection).toEqual([a, c]);
    store().selectPage(a!, { toggle: true });
    expect(store().selection).toEqual([c]);
    store().selectPage(b!);
    store().selectPage(d!, { range: true });
    expect(store().selection).toEqual([b, c, d]);
    store().selectAll();
    expect(store().selection).toHaveLength(4);
    store().clearSelection();
    expect(store().selection).toEqual([]);
  });
});

describe('undo / redo', () => {
  it('undoes and redoes delete, add and resize in order', () => {
    const [a, , c] = ids();
    store().deletePages([a!, c!]);
    expect(order()).toEqual(['s1', 's3']);

    store().addBlankPages({ position: { type: 'start' }, count: 2, width: 100, height: 100 });
    expect(order()).toEqual(['blank', 'blank', 's1', 's3']);

    const target = ids()[2]!;
    store().resizePages([target], { width: 300, height: 300, fit: 'fit', margin: 0 });
    expect(store().pages[2]).toMatchObject({ resize: { width: 300 } });
    expect(store().past.map((h) => h.label)).toEqual(['Delete 2 pages', 'Add 2 pages', 'Resize 1 page']);

    store().undo();
    expect(store().pages[2]).toMatchObject({ resize: null });
    store().undo();
    expect(order()).toEqual(['s1', 's3']);
    store().undo();
    expect(order()).toEqual(['s0', 's1', 's2', 's3']);
    expect(selectCanUndo(store())).toBe(false);

    store().redo();
    expect(order()).toEqual(['s1', 's3']);
    store().redo();
    store().redo();
    expect(order()).toEqual(['blank', 'blank', 's1', 's3']);
    expect(store().pages[2]).toMatchObject({ resize: { width: 300 } });
    expect(selectCanRedo(store())).toBe(false);
  });

  it('restores the exact same page objects (ids) after undo', () => {
    const before = store().pages;
    store().deletePages([before[1]!.id]);
    store().undo();
    expect(store().pages).toBe(before);
  });

  it('clears the redo stack after a new edit', () => {
    store().deletePages([ids()[0]!]);
    store().undo();
    expect(selectCanRedo(store())).toBe(true);
    store().addBlankPages({ position: { type: 'end' }, count: 1, width: 100, height: 100 });
    expect(selectCanRedo(store())).toBe(false);
  });

  it('restores the selection and a valid current page', () => {
    const [a, b] = ids();
    store().selectPage(a!);
    store().selectPage(b!, { toggle: true });
    store().deletePages([a!, b!]);
    expect(store().selection).toEqual([]);
    expect(ids()).not.toContain(store().currentPageId === a ? 'x' : a);
    expect(store().pages.some((p) => p.id === store().currentPageId)).toBe(true);
    store().undo();
    expect(store().selection).toEqual([a, b]);
  });

  it('does not let delete-all through and leaves history unchanged', () => {
    expect(() => store().deletePages(ids())).toThrow(/at least one page/);
    expect(store().pages).toHaveLength(4);
    expect(store().past).toHaveLength(0);
  });

  it('caps history length', () => {
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) {
      store().addBlankPages({ position: { type: 'end' }, count: 1, width: 100, height: 100 });
    }
    expect(store().past).toHaveLength(HISTORY_LIMIT);
  });

  it('tracks unsaved changes', () => {
    expect(selectIsDirty(store())).toBe(false);
    store().deletePages([ids()[0]!]);
    expect(selectIsDirty(store())).toBe(true);
  });
});
