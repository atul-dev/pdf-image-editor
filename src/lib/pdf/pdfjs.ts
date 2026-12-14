/**
 * Lazily loads PDF.js and points it at locally served assets only.
 * The worker script and all runtime data (CMaps, standard fonts, ICC profiles,
 * WASM image decoders) are bundled with the app and precached by the service
 * worker, so rendering works offline and never contacts a CDN.
 */
import type * as PdfjsLib from 'pdfjs-dist';

let pdfjsPromise: Promise<typeof PdfjsLib> | null = null;

export function getPdfjs(): Promise<typeof PdfjsLib> {
  pdfjsPromise ??= (async () => {
    const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  })().catch((error: unknown) => {
    pdfjsPromise = null;
    throw error;
  });
  return pdfjsPromise;
}

export function pdfjsAssetBase(): string {
  return new URL(`${import.meta.env.BASE_URL}pdfjs/`, window.location.href).href;
}
