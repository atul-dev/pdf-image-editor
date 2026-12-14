import { useCallback } from 'react';
import { useEditorStore, selectIsDirty } from '@/store/editor-store';
import { toast } from '@/store/toast-store';
import { describeError } from '@/lib/pdf/errors';
import { looksLikePdfFile } from '@/lib/pdf/pdf-loader';

/** Opens a local file, with confirmation if unsaved changes would be lost. */
export function useOpenFile(): (file: File) => Promise<void> {
  return useCallback(async (file: File) => {
    const state = useEditorStore.getState();
    if (!looksLikePdfFile(file)) {
      toast.error('Not a PDF file', `“${file.name}” is not a PDF document.`);
      return;
    }
    if (selectIsDirty(state) && !window.confirm('Opening another file will discard your unsaved changes. Continue?')) return;
    try {
      const { warning } = await state.openFile(file);
      if (warning) toast.warning('Large document', warning);
    } catch (error) {
      toast.error('Could not open PDF', describeError(error));
    }
  }, []);
}
