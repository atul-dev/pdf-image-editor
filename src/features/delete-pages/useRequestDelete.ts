import { useCallback } from 'react';
import { useEditorStore } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { toast } from '@/store/toast-store';
import { describeError } from '@/lib/pdf/errors';

export const ALL_PAGES_MESSAGE = 'A PDF must contain at least one page. Deselect at least one page, or add a blank page first.';

/** Deletes one page immediately, asks for confirmation for several, refuses to delete all. */
export function useRequestDelete(): (ids: string[]) => void {
  return useCallback((ids: string[]) => {
    const { pages } = useEditorStore.getState();
    const unique = [...new Set(ids)].filter((id) => pages.some((p) => p.id === id));
    if (unique.length === 0) return;
    if (unique.length >= pages.length) {
      toast.error('Cannot delete every page', ALL_PAGES_MESSAGE);
      return;
    }
    if (unique.length > 1) {
      useUiStore.getState().setPendingDelete(unique);
      return;
    }
    performDelete(unique);
  }, []);
}

export function performDelete(ids: string[]): boolean {
  const store = useEditorStore.getState();
  const label =
    ids.length === 1 ? `Page ${store.pages.findIndex((p) => p.id === ids[0]) + 1} deleted` : `${ids.length} pages deleted`;
  try {
    store.deletePages(ids);
    toast.success(label, 'Use Undo (Ctrl+Z) to restore.');
    return true;
  } catch (error) {
    toast.error('Delete failed', describeError(error));
    return false;
  }
}
