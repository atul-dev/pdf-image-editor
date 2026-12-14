/**
 * Central editor state.
 *
 * History uses snapshots of the page-descriptor array. Descriptors are small
 * immutable objects shared between snapshots, and the original PDF bytes are
 * stored once outside the history, so each undo step costs a few bytes per
 * page rather than a copy of the document.
 */
import { create } from 'zustand';
import type { InsertPosition, PageDescriptor, ResizeSpec, SourceDocumentInfo } from '@/types/document';
import {
  createInitialPages,
  deletePages as deletePagesOp,
  indexOfPage,
  insertBlankPages,
  resetPageSizes,
  resizePages as resizePagesOp,
} from '@/lib/pdf/pdf-editor';
import { describeError, PdfError } from '@/lib/pdf/errors';
import { getPageSize } from '@/lib/pdf/geometry';
import { loadPdf, LARGE_FILE_BYTES } from '@/lib/pdf/pdf-loader';
import { createPdfRenderer, type PageRenderer } from '@/lib/pdf/pdf-renderer';
import { exportInBackground } from '@/lib/pdf/pdf-worker-client';
import { downloadBytes, sanitizeFileName } from '@/lib/file/download';

export const HISTORY_LIMIT = 200;

export interface HistoryEntry {
  label: string;
  pages: PageDescriptor[];
  selection: string[];
  currentPageId: string | null;
}

export type LoadStatus = 'empty' | 'loading' | 'ready' | 'error';

export interface EditorState {
  status: LoadStatus;
  loadError: string | null;
  fileName: string | null;
  fileSize: number;
  sourceBytes: Uint8Array | null;
  sourceInfo: SourceDocumentInfo | null;
  renderer: PageRenderer | null;
  /** Incremented for each opened document, so views can reset. */
  documentKey: number;

  pages: PageDescriptor[];
  selection: string[];
  anchorId: string | null;
  currentPageId: string | null;

  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Counts edits, to detect unsaved changes. */
  revision: number;
  savedRevision: number;

  isExporting: boolean;
}

export interface SelectOptions {
  toggle?: boolean;
  range?: boolean;
}

export interface EditorActions {
  openFile(file: File): Promise<{ warning?: string }>;
  closeDocument(): Promise<void>;

  selectPage(id: string, options?: SelectOptions): void;
  setSelection(ids: string[]): void;
  selectAll(): void;
  clearSelection(): void;
  setCurrentPage(id: string): void;
  goToIndex(index: number): void;

  deletePages(ids: string[]): void;
  addBlankPages(options: { position: InsertPosition; count: number; width: number; height: number }): string[];
  resizePages(ids: string[], spec: ResizeSpec): void;
  resetPageSizes(ids: string[]): void;

  undo(): void;
  redo(): void;

  exportPdf(fileName: string): Promise<string>;
}

export type EditorStore = EditorState & EditorActions;

const initialState: EditorState = {
  status: 'empty',
  loadError: null,
  fileName: null,
  fileSize: 0,
  sourceBytes: null,
  sourceInfo: null,
  renderer: null,
  documentKey: 0,
  pages: [],
  selection: [],
  anchorId: null,
  currentPageId: null,
  past: [],
  future: [],
  revision: 0,
  savedRevision: 0,
  isExporting: false,
};

function pluralPages(n: number): string {
  return `${n} page${n === 1 ? '' : 's'}`;
}

/** Keep selection ordered by document order. */
function orderSelection(pages: readonly PageDescriptor[], ids: Iterable<string>): string[] {
  const set = new Set(ids);
  return pages.filter((p) => set.has(p.id)).map((p) => p.id);
}

let loadToken = 0;

export const useEditorStore = create<EditorStore>()((set, get) => {
  /** Records the current state in history and applies a new page list. */
  function commit(label: string, pages: PageDescriptor[], patch: Partial<EditorState> = {}): void {
    const s = get();
    const entry: HistoryEntry = { label, pages: s.pages, selection: s.selection, currentPageId: s.currentPageId };
    const past = [...s.past, entry];
    if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
    set({ pages, past, future: [], revision: s.revision + 1, ...patch });
  }

  function restore(entry: HistoryEntry): Partial<EditorState> {
    const selection = orderSelection(entry.pages, entry.selection);
    const currentPageId =
      entry.currentPageId && entry.pages.some((p) => p.id === entry.currentPageId)
        ? entry.currentPageId
        : (entry.pages[0]?.id ?? null);
    return { pages: entry.pages, selection, currentPageId, anchorId: selection[0] ?? null };
  }

  return {
    ...initialState,

    async openFile(file) {
      const token = ++loadToken;
      set({ status: 'loading', loadError: null });
      try {
        const loaded = await loadPdf(file);
        if (token !== loadToken) {
          await loaded.renderDoc.destroy();
          return {};
        }
        const previous = get().renderer;
        const pages = createInitialPages(loaded.info);
        set({
          ...initialState,
          status: 'ready',
          fileName: file.name,
          fileSize: file.size,
          sourceBytes: loaded.bytes,
          sourceInfo: loaded.info,
          renderer: createPdfRenderer(loaded.renderDoc, loaded.info),
          documentKey: get().documentKey + 1,
          pages,
          currentPageId: pages[0]?.id ?? null,
          selection: [],
        });
        await previous?.destroy();
        return file.size > LARGE_FILE_BYTES
          ? { warning: 'This is a very large file. Editing works, but rendering and export may be slow.' }
          : {};
      } catch (error) {
        if (token !== loadToken) return {};
        // Keep the previously open document (if any) when a new file fails to load.
        set({ status: get().renderer ? 'ready' : 'error', loadError: describeError(error) });
        throw error instanceof PdfError ? error : new PdfError('unknown', describeError(error), { cause: error });
      }
    },

    async closeDocument() {
      loadToken++;
      const renderer = get().renderer;
      set({ ...initialState, documentKey: get().documentKey + 1 });
      await renderer?.destroy();
    },

    selectPage(id, options = {}) {
      const { pages, selection, anchorId } = get();
      if (!pages.some((p) => p.id === id)) return;
      if (options.range && anchorId) {
        const a = indexOfPage(pages, anchorId);
        const b = indexOfPage(pages, id);
        if (a >= 0) {
          const [from, to] = a < b ? [a, b] : [b, a];
          const range = pages.slice(from, to + 1).map((p) => p.id);
          const ids = options.toggle ? [...selection, ...range] : range;
          set({ selection: orderSelection(pages, ids), currentPageId: id });
          return;
        }
      }
      if (options.toggle) {
        const has = selection.includes(id);
        const ids = has ? selection.filter((s) => s !== id) : [...selection, id];
        set({ selection: orderSelection(pages, ids), anchorId: id, currentPageId: id });
        return;
      }
      set({ selection: [id], anchorId: id, currentPageId: id });
    },

    setSelection(ids) {
      set({ selection: orderSelection(get().pages, ids) });
    },

    selectAll() {
      const { pages } = get();
      set({ selection: pages.map((p) => p.id), anchorId: pages[0]?.id ?? null });
    },

    clearSelection() {
      set({ selection: [], anchorId: null });
    },

    setCurrentPage(id) {
      if (get().pages.some((p) => p.id === id)) set({ currentPageId: id });
    },

    goToIndex(index) {
      const page = get().pages[index];
      if (page) set({ currentPageId: page.id });
    },

    deletePages(ids) {
      const { pages, currentPageId, selection } = get();
      const next = deletePagesOp(pages, ids);
      const removed = new Set(ids);
      let current = currentPageId;
      if (!current || removed.has(current)) {
        // Move to the first remaining page at or after the old position.
        const oldIndex = Math.max(0, indexOfPage(pages, currentPageId));
        const after = pages.slice(oldIndex).find((p) => !removed.has(p.id));
        current = after?.id ?? next[next.length - 1]!.id;
      }
      const deletedCount = pages.length - next.length;
      commit(`Delete ${pluralPages(deletedCount)}`, next, {
        selection: selection.filter((s) => !removed.has(s)),
        currentPageId: current,
        anchorId: null,
      });
    },

    addBlankPages(options) {
      const { pages: next, insertedIds } = insertBlankPages(get().pages, options);
      commit(`Add ${pluralPages(insertedIds.length)}`, next, {
        selection: insertedIds,
        anchorId: insertedIds[0] ?? null,
        currentPageId: insertedIds[0] ?? get().currentPageId,
      });
      return insertedIds;
    },

    resizePages(ids, spec) {
      const next = resizePagesOp(get().pages, ids, spec);
      commit(`Resize ${pluralPages(new Set(ids).size)}`, next);
    },

    resetPageSizes(ids) {
      const { pages } = get();
      const next = resetPageSizes(pages, ids);
      if (next.every((p, i) => p === pages[i])) return;
      commit(`Restore original size`, next);
    },

    undo() {
      const s = get();
      const entry = s.past[s.past.length - 1];
      if (!entry) return;
      const current: HistoryEntry = {
        label: entry.label,
        pages: s.pages,
        selection: s.selection,
        currentPageId: s.currentPageId,
      };
      set({
        ...restore(entry),
        past: s.past.slice(0, -1),
        future: [...s.future, current],
        revision: s.revision + 1,
      });
    },

    redo() {
      const s = get();
      const entry = s.future[s.future.length - 1];
      if (!entry) return;
      const current: HistoryEntry = {
        label: entry.label,
        pages: s.pages,
        selection: s.selection,
        currentPageId: s.currentPageId,
      };
      set({
        ...restore(entry),
        past: [...s.past, current],
        future: s.future.slice(0, -1),
        revision: s.revision + 1,
      });
    },

    async exportPdf(requestedName) {
      const s = get();
      if (s.status !== 'ready' || s.pages.length === 0) throw new PdfError('export-failed', 'There is no document to export.');
      if (s.isExporting) throw new PdfError('export-failed', 'An export is already in progress.');
      const fileName = sanitizeFileName(requestedName);
      const revision = s.revision;
      set({ isExporting: true });
      try {
        const expectedSizes = s.pages.map((p) => getPageSize(p, s.sourceInfo));
        const bytes = await exportInBackground(
          { sourceBytes: s.sourceBytes, pages: s.pages, title: s.sourceInfo?.title },
          expectedSizes,
        );
        downloadBytes(bytes, fileName);
        set({ savedRevision: revision });
        return fileName;
      } finally {
        set({ isExporting: false });
      }
    },
  };
});

/** Derived helpers */
export const selectCanUndo = (s: EditorState) => s.past.length > 0;
export const selectCanRedo = (s: EditorState) => s.future.length > 0;
export const selectIsDirty = (s: EditorState) => s.status === 'ready' && s.revision !== s.savedRevision;
export const selectCurrentIndex = (s: EditorState) => indexOfPage(s.pages, s.currentPageId);

/** Test helper: reset the store between tests. */
export function resetEditorStore(): void {
  useEditorStore.setState({ ...initialState });
}
