import { useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, MoveHorizontal, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Tooltip } from '@/components/ui/tooltip';
import { useEditorStore, selectCurrentIndex } from '@/store/editor-store';
import { useUiStore, ZOOM_LEVELS } from '@/store/ui-store';
import { cn } from '@/utils/cn';

export function ViewerControls() {
  const pageCount = useEditorStore((s) => s.pages.length);
  const currentIndex = useEditorStore(selectCurrentIndex);
  const goToIndex = useEditorStore((s) => s.goToIndex);
  const { zoom, zoomMode, zoomIn, zoomOut, setZoom, setZoomMode } = useUiStore();
  // While the user types, show their draft; otherwise show the current page.
  const [draft, setDraft] = useState<string | null>(null);
  const pageInput = draft ?? String(currentIndex + 1);

  const commitPageInput = () => {
    const n = Number.parseInt(pageInput, 10);
    if (Number.isFinite(n)) goToIndex(Math.min(pageCount, Math.max(1, n)) - 1);
    setDraft(null);
  };

  return (
    <div className="flex h-11 shrink-0 items-center justify-center gap-1 border-b bg-card/80 px-3 backdrop-blur">
      <Tooltip content="Previous page (←)">
        <span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Previous page"
            disabled={currentIndex <= 0}
            onClick={() => goToIndex(currentIndex - 1)}
          >
            <ChevronLeft />
          </Button>
        </span>
      </Tooltip>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Input
          aria-label="Current page"
          className="h-7 w-12 px-1.5 text-center text-xs"
          value={pageInput}
          inputMode="numeric"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitPageInput}
          onKeyDown={(e) => e.key === 'Enter' && commitPageInput()}
        />
        <span data-testid="page-indicator">of {pageCount}</span>
      </div>
      <Tooltip content="Next page (→)">
        <span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Next page"
            disabled={currentIndex >= pageCount - 1}
            onClick={() => goToIndex(currentIndex + 1)}
          >
            <ChevronRight />
          </Button>
        </span>
      </Tooltip>

      <Separator orientation="vertical" className="mx-2" />

      <Tooltip content="Zoom out (−)">
        <Button variant="ghost" size="icon-xs" aria-label="Zoom out" onClick={zoomOut}>
          <ZoomOut />
        </Button>
      </Tooltip>
      <select
        aria-label="Zoom level"
        className="h-7 rounded-md border border-input bg-card px-1.5 text-xs tabular-nums shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
        value={zoomMode === 'custom' ? String(zoom) : zoomMode}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'fit-page' || v === 'fit-width') setZoomMode(v);
          else setZoom(Number(v));
        }}
      >
        <option value="fit-page">Fit page ({Math.round(zoom * 100)}%)</option>
        <option value="fit-width">Fit width ({Math.round(zoom * 100)}%)</option>
        {!ZOOM_LEVELS.includes(zoom) && zoomMode === 'custom' && <option value={String(zoom)}>{Math.round(zoom * 100)}%</option>}
        {ZOOM_LEVELS.map((z) => (
          <option key={z} value={String(z)}>
            {Math.round(z * 100)}%
          </option>
        ))}
      </select>
      <Tooltip content="Zoom in (+)">
        <Button variant="ghost" size="icon-xs" aria-label="Zoom in" onClick={zoomIn}>
          <ZoomIn />
        </Button>
      </Tooltip>
      <Tooltip content="Fit to page">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Fit to page"
          aria-pressed={zoomMode === 'fit-page'}
          className={cn(zoomMode === 'fit-page' && 'bg-accent text-foreground')}
          onClick={() => setZoomMode('fit-page')}
        >
          <Maximize />
        </Button>
      </Tooltip>
      <Tooltip content="Fit to width">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Fit to width"
          aria-pressed={zoomMode === 'fit-width'}
          className={cn(zoomMode === 'fit-width' && 'bg-accent text-foreground')}
          onClick={() => setZoomMode('fit-width')}
        >
          <MoveHorizontal />
        </Button>
      </Tooltip>
    </div>
  );
}
