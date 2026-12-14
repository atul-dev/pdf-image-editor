import { useEffect } from 'react';
import { useEditorStore } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { useRequestDelete } from '@/features/delete-pages/useRequestDelete';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Global shortcuts: Ctrl/⌘+Z undo, Ctrl/⌘+Shift+Z or Ctrl+Y redo, Ctrl/⌘+A select all,
 * Delete/Backspace delete selection, ←/→/PageUp/PageDown navigate, Ctrl/⌘+S export,
 * Ctrl/⌘+O open, Escape clear selection, +/- zoom.
 */
export function useKeyboardShortcuts(openFilePicker: () => void, enabled = true): void {
  const requestDelete = useRequestDelete();

  useEffect(() => {
    // PDF shortcuts are inactive while another section (Image Tools) is shown.
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const editor = useEditorStore.getState();
      const ui = useUiStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'o') {
        e.preventDefault();
        openFilePicker();
        return;
      }
      if (editor.status !== 'ready') return;
      const editable = isEditableTarget(e.target);

      if (mod && key === 'z' && !editable) {
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
      } else if (mod && key === 'y' && !editable) {
        e.preventDefault();
        editor.redo();
      } else if (mod && key === 's') {
        e.preventDefault();
        ui.setExportDialogOpen(true);
      } else if (editable) {
        return;
      } else if (mod && key === 'a') {
        e.preventDefault();
        editor.selectAll();
      } else if (key === 'delete' || key === 'backspace') {
        if (editor.selection.length > 0) {
          e.preventDefault();
          requestDelete(editor.selection);
        }
      } else if (key === 'escape') {
        editor.clearSelection();
      } else if (['arrowright', 'arrowdown', 'pagedown'].includes(key) && !mod) {
        const i = editor.pages.findIndex((p) => p.id === editor.currentPageId);
        editor.goToIndex(Math.min(editor.pages.length - 1, i + 1));
        e.preventDefault();
      } else if (['arrowleft', 'arrowup', 'pageup'].includes(key) && !mod) {
        const i = editor.pages.findIndex((p) => p.id === editor.currentPageId);
        editor.goToIndex(Math.max(0, i - 1));
        e.preventDefault();
      } else if (key === 'home') {
        editor.goToIndex(0);
      } else if (key === 'end') {
        editor.goToIndex(editor.pages.length - 1);
      } else if ((key === '+' || key === '=') && !mod) {
        ui.zoomIn();
      } else if (key === '-' && !mod) {
        ui.zoomOut();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openFilePicker, requestDelete, enabled]);
}
