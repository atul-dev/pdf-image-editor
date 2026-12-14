import type { EncodeCapabilities } from './types';

export interface ImageToolsSupport extends EncodeCapabilities {
  /** Images can be processed in Web Workers (OffscreenCanvas available). */
  workers: boolean;
  /** Folders can be written directly (File System Access API). */
  saveToFolder: boolean;
  /** Folders can be picked with <input webkitdirectory>. */
  folderInput: boolean;
}

let cached: Promise<ImageToolsSupport> | null = null;

export function detectImageSupport(): Promise<ImageToolsSupport> {
  cached ??= (async () => {
    const workers =
      typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && 'convertToBlob' in OffscreenCanvas.prototype;
    let webpEncode = false;
    try {
      if (workers) {
        const canvas = new OffscreenCanvas(2, 2);
        canvas.getContext('2d'); // convertToBlob needs a rendering context
        webpEncode = (await canvas.convertToBlob({ type: 'image/webp' })).type === 'image/webp';
      } else {
        const c = document.createElement('canvas');
        c.width = c.height = 2;
        c.getContext('2d');
        webpEncode = c.toDataURL('image/webp').startsWith('data:image/webp');
      }
    } catch {
      webpEncode = false;
    }
    return {
      workers,
      webpEncode,
      saveToFolder: typeof window !== 'undefined' && 'showDirectoryPicker' in window,
      folderInput: typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input'),
    };
  })();
  return cached;
}
