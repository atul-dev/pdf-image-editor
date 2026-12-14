import { useLayoutEffect, useRef, useState } from 'react';
import { PageCanvas } from '@/components/common/PageCanvas';
import { useEditorStore, selectCurrentIndex } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { getPageSize } from '@/lib/pdf/geometry';
import { describePageSize } from '@/lib/pdf/page-sizes';
import { formatSize } from '@/utils/units';
import { ViewerControls } from './ViewerControls';

/** CSS pixels per PDF point at 100% zoom. */
const CSS_PX_PER_PT = 96 / 72;
const PADDING = 48;

export function Workspace() {
  const pages = useEditorStore((s) => s.pages);
  const info = useEditorStore((s) => s.sourceInfo);
  const currentIndex = useEditorStore(selectCurrentIndex);
  const zoom = useUiStore((s) => s.zoom);
  const zoomMode = useUiStore((s) => s.zoomMode);
  const setEffectiveZoom = useUiStore((s) => s.setEffectiveZoom);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 800, height: 600 });

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setViewport({ width: el.clientWidth, height: el.clientHeight });
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const page = pages[currentIndex];
  const size = page ? getPageSize(page, info) : null;

  // Resolve fit modes into a concrete zoom factor.
  let effectiveZoom = zoom;
  if (size && zoomMode !== 'custom') {
    const fitW = (viewport.width - PADDING * 2) / (size.width * CSS_PX_PER_PT);
    const fitH = (viewport.height - PADDING * 2) / (size.height * CSS_PX_PER_PT);
    effectiveZoom = Math.max(0.05, zoomMode === 'fit-width' ? fitW : Math.min(fitW, fitH));
  }
  useLayoutEffect(() => {
    if (zoomMode !== 'custom' && Math.abs(effectiveZoom - zoom) > 0.001) setEffectiveZoom(effectiveZoom);
  }, [effectiveZoom, zoom, zoomMode, setEffectiveZoom]);

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0 });
  }, [page?.id]);

  const cssWidth = size ? Math.round(size.width * CSS_PX_PER_PT * effectiveZoom) : 0;

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-workspace" aria-label="Page preview">
      <ViewerControls />
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto" data-testid="workspace">
        {page && size && (
          <div className="flex min-h-full min-w-fit flex-col items-center justify-center gap-3" style={{ padding: PADDING }}>
            <div
              className="shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_8px_24px_-6px_rgba(0,0,0,0.18)]"
              data-testid="main-page"
              data-page-number={currentIndex + 1}
            >
              <PageCanvas key={page.id} page={page} cssWidth={cssWidth} variant="full" />
            </div>
            <p className="text-xs text-muted-foreground tabular-nums" data-testid="main-page-size">
              Page {currentIndex + 1} · {describePageSize(size)} · {formatSize(size, 'mm')}
              {page.kind === 'blank' ? ' · blank page' : page.resize ? ' · resized' : ''}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
