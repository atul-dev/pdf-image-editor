import { useEffect, useRef, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import type { PageDescriptor } from '@/types/document';
import { useEditorStore } from '@/store/editor-store';
import { getPageSize } from '@/lib/pdf/geometry';
import { descriptorRenderKey } from '@/lib/pdf/pdf-renderer';
import { isAbortError } from '@/lib/pdf/render-queue';
import { useInView } from '@/hooks/useInView';
import { cn } from '@/utils/cn';

interface PageCanvasProps {
  page: PageDescriptor;
  /** Displayed width in CSS pixels. */
  cssWidth: number;
  /** `thumbnail` renders lazily and uses the shared cache; `full` renders at full priority. */
  variant: 'thumbnail' | 'full';
  className?: string;
}

/**
 * Displays a rendered page. Blank pages are drawn by CSS (no rendering needed).
 * The previous image stays visible while a new resolution renders, avoiding flicker.
 */
export function PageCanvas({ page, cssWidth, variant, className }: PageCanvasProps) {
  const renderer = useEditorStore((s) => s.renderer);
  const info = useEditorStore((s) => s.sourceInfo);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inView = useInView(containerRef, variant === 'thumbnail' ? '400px' : '0px');
  // Keys of the last successfully drawn / failed render requests. Status is derived from them.
  const [drawnKey, setDrawnKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const size = getPageSize(page, info);
  const cssHeight = (cssWidth * size.height) / size.width;
  const renderKey = descriptorRenderKey(page);
  const visible = variant === 'full' || inView;
  const requestKey = `${renderKey}@${cssWidth}`;
  const state = failedKey === requestKey ? 'error' : drawnKey === requestKey ? 'done' : drawnKey ? 'stale' : 'loading';

  useEffect(() => {
    if (!renderer || !visible || page.kind === 'blank' || cssWidth <= 0) return;
    const controller = new AbortController();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixelWidth = cssWidth * dpr;
    const job =
      variant === 'thumbnail'
        ? renderer.thumbnail(page, Math.round(pixelWidth), controller.signal)
        : renderer.render(page, pixelWidth / size.width, { signal: controller.signal, priority: 'high' });
    job.then(
      (source) => {
        const canvas = canvasRef.current;
        if (!canvas || controller.signal.aborted) return;
        canvas.width = source.width;
        canvas.height = source.height;
        canvas.getContext('2d')?.drawImage(source, 0, 0);
        // Full-size renders aren't cached; release their memory right away.
        if (variant === 'full') {
          source.width = 0;
          source.height = 0;
        }
        setDrawnKey(requestKey);
      },
      (error: unknown) => {
        if (!isAbortError(error) && !controller.signal.aborted) setFailedKey(requestKey);
      },
    );
    return () => controller.abort();
    // `page` identity changes on unrelated edits; the render key captures what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderer, requestKey, visible, variant, size.width]);

  return (
    <div
      ref={containerRef}
      className={cn('relative overflow-hidden bg-white', className)}
      style={{ width: cssWidth, height: cssHeight }}
      data-render-state={page.kind === 'blank' ? 'done' : state}
    >
      {page.kind === 'source' && <canvas ref={canvasRef} className="block size-full" aria-hidden="true" />}
      {page.kind === 'source' && state === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground/60" aria-label="Rendering page" />
        </div>
      )}
      {state === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-muted text-xs text-muted-foreground">
          <ImageOff className="size-5" />
          Preview unavailable
        </div>
      )}
    </div>
  );
}
