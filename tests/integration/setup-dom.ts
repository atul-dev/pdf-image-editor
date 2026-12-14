/**
 * jsdom has no canvas, no object URLs and no layout. These stubs stand in for
 * browser APIs only; all PDF logic (store, operations, pdf-lib parsing and
 * export) runs for real. PDF.js rendering is replaced by blank canvases.
 */
import { vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

export const downloads: { name: string; blob: Blob }[] = [];

export function installDomStubs(): void {
  const ctx = { fillRect() {}, drawImage() {}, fillStyle: '' };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  const urls = new Map<string, Blob>();
  let n = 0;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:test/${++n}`;
    urls.set(url, blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url: string) => void urls.delete(url));
  HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
    const blob = urls.get(this.href);
    if (blob) downloads.push({ name: this.download, blob });
  });

  window.confirm = vi.fn(() => true);
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver ??= RO as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= function () {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
}

/** Minimal PDF.js stand-in: page count is read with pdf-lib so it matches the real document. */
export const fakePdfjs = {
  getPdfjs: async () => ({
    getDocument: ({ data }: { data: Uint8Array }) => {
      const promise = PDFDocument.load(data, { ignoreEncryption: true }).then((doc) => ({
        numPages: doc.getPageCount(),
        destroy: async () => {},
      }));
      return { promise, onPassword: null, destroy: async () => {} };
    },
  }),
  pdfjsAssetBase: () => 'http://localhost/pdfjs/',
};

export const fakeRenderer = {
  createPdfRenderer: () => {
    const canvas = () => Object.assign(document.createElement('canvas'), { width: 10, height: 10 });
    return {
      render: async () => canvas(),
      thumbnail: async () => canvas(),
      destroy: async () => {},
    };
  },
};
