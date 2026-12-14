/**
 * Renders page descriptors with PDF.js.
 *
 * Edited pages are rendered from the *original* document and composited on
 * the client using exactly the same placement math as the exporter
 * (`computePlacement`), so previews match the exported file without having to
 * regenerate the PDF after every edit.
 *
 * - A shared queue caps concurrent PDF.js renders; the main view has priority.
 * - Thumbnails are cached in a small LRU; evicted canvases are released.
 * - Render tasks are cancelled through AbortSignals when no longer needed.
 */
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { PageDescriptor, SourceDocumentInfo } from '@/types/document';
import { computePlacement, getPageSize } from './geometry';
import { RenderQueue, abortError, type Priority } from './render-queue';

/** Max pixels per canvas (≈ 16.7 MP), below the limits of all major browsers. */
const MAX_CANVAS_PIXELS = 4096 * 4096;
const THUMBNAIL_CACHE_SIZE = 240;

export interface PageRenderer {
  /** Renders a page so that 1 PDF point = `scale` device pixels. */
  render(
    page: PageDescriptor,
    scale: number,
    options?: { signal?: AbortSignal; priority?: Priority },
  ): Promise<HTMLCanvasElement>;
  /** Cached rendering at a given pixel width. */
  thumbnail(page: PageDescriptor, pixelWidth: number, signal?: AbortSignal): Promise<HTMLCanvasElement>;
  destroy(): Promise<void>;
}

export function descriptorRenderKey(page: PageDescriptor): string {
  if (page.kind === 'blank') return `b:${page.width}x${page.height}`;
  const r = page.resize;
  return r ? `s${page.sourceIndex}:${r.width}x${r.height}:${r.fit}:${r.margin}` : `s${page.sourceIndex}`;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function releaseCanvas(canvas: HTMLCanvasElement): void {
  // Shrinking to 0 lets browsers (notably Safari) free the backing store immediately.
  canvas.width = 0;
  canvas.height = 0;
}

export function createPdfRenderer(doc: PDFDocumentProxy, info: SourceDocumentInfo): PageRenderer {
  const queue = new RenderQueue(2);
  const cache = new Map<string, HTMLCanvasElement>();
  const inflight = new Map<string, Promise<HTMLCanvasElement>>();
  let destroyed = false;

  async function renderSourceInto(
    pdfPage: PDFPageProxy,
    ctx: CanvasRenderingContext2D,
    scale: number,
    signal?: AbortSignal,
  ): Promise<void> {
    const viewport = pdfPage.getViewport({ scale });
    const task: RenderTask = pdfPage.render({ canvas: ctx.canvas, canvasContext: ctx, viewport, background: 'rgb(255,255,255)' });
    const onAbort = () => task.cancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      await task.promise;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async function renderNow(page: PageDescriptor, requestedScale: number, signal?: AbortSignal): Promise<HTMLCanvasElement> {
    if (destroyed) throw abortError();
    if (signal?.aborted) throw abortError();
    const size = getPageSize(page, info);
    const scale = Math.min(requestedScale, Math.sqrt(MAX_CANVAS_PIXELS / (size.width * size.height)));
    const out = createCanvas(size.width * scale, size.height * scale);
    const ctx = out.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    if (page.kind === 'blank') return out;

    const pdfPage = await doc.getPage(page.sourceIndex + 1);
    try {
      if (!page.resize) {
        await renderSourceInto(pdfPage, ctx, scale, signal);
        return out;
      }
      const src = info.pages[page.sourceIndex]!;
      const placement = computePlacement(src, page.resize, page.resize.fit, page.resize.margin);
      const inner = createCanvas(src.width * placement.scale * scale, src.height * placement.scale * scale);
      const innerCtx = inner.getContext('2d', { alpha: false });
      if (!innerCtx) throw new Error('Canvas 2D is not available in this browser.');
      try {
        await renderSourceInto(pdfPage, innerCtx, placement.scale * scale, signal);
        ctx.drawImage(inner, placement.offsetX * scale, placement.offsetY * scale);
      } finally {
        releaseCanvas(inner);
      }
      return out;
    } catch (error) {
      releaseCanvas(out);
      throw error;
    } finally {
      pdfPage.cleanup();
    }
  }

  function remember(key: string, canvas: HTMLCanvasElement): void {
    cache.set(key, canvas);
    while (cache.size > THUMBNAIL_CACHE_SIZE) {
      const oldest = cache.keys().next().value as string;
      const evicted = cache.get(oldest);
      cache.delete(oldest);
      if (evicted) releaseCanvas(evicted);
    }
  }

  return {
    render(page, scale, options = {}) {
      return queue.schedule(() => renderNow(page, scale, options.signal), options.priority ?? 'high', options.signal);
    },

    thumbnail(page, pixelWidth, signal) {
      const key = `${descriptorRenderKey(page)}@${Math.round(pixelWidth)}`;
      const cached = cache.get(key);
      if (cached) {
        // Refresh LRU position.
        cache.delete(key);
        cache.set(key, cached);
        return Promise.resolve(cached);
      }
      let promise = inflight.get(key);
      if (!promise) {
        // Thumbnail renders are shared between callers, so they are not tied to one caller's signal.
        const scale = pixelWidth / getPageSize(page, info).width;
        promise = queue
          .schedule(() => renderNow(page, scale), 'low')
          .then((canvas) => {
            remember(key, canvas);
            return canvas;
          })
          .finally(() => inflight.delete(key));
        inflight.set(key, promise);
      }
      if (!signal) return promise;
      return new Promise<HTMLCanvasElement>((resolve, reject) => {
        if (signal.aborted) return reject(abortError());
        signal.addEventListener('abort', () => reject(abortError()), { once: true });
        promise.then(resolve, reject);
      });
    },

    async destroy() {
      destroyed = true;
      queue.clear();
      for (const canvas of cache.values()) releaseCanvas(canvas);
      cache.clear();
      await doc.destroy();
    },
  };
}
