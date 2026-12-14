import { FileText, RotateCcw, Scaling, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useEditorStore, selectCurrentIndex } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { getPageSize } from '@/lib/pdf/geometry';
import { describePageSize, orientationOf } from '@/lib/pdf/page-sizes';
import { formatSize } from '@/utils/units';
import { useRequestDelete } from '@/features/delete-pages/useRequestDelete';

function Row({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

export function PageInfoPanel() {
  const pages = useEditorStore((s) => s.pages);
  const info = useEditorStore((s) => s.sourceInfo);
  const selection = useEditorStore((s) => s.selection);
  const currentIndex = useEditorStore(selectCurrentIndex);
  const resetPageSizes = useEditorStore((s) => s.resetPageSizes);
  const setTab = useUiStore((s) => s.setInspectorTab);
  const requestDelete = useRequestDelete();
  const page = pages[currentIndex];
  if (!page) return null;
  const size = getPageSize(page, info);
  const original = page.kind === 'source' ? info?.pages[page.sourceIndex] : undefined;

  return (
    <div className="flex flex-col gap-4" data-testid="page-info-panel">
      <div className="flex items-center gap-2.5">
        <div className="flex size-9 items-center justify-center rounded-md bg-muted">
          <FileText className="size-4 text-muted-foreground" />
        </div>
        <div>
          <div className="text-sm font-semibold">Page {currentIndex + 1}</div>
          <div className="text-xs text-muted-foreground">of {pages.length}</div>
        </div>
      </div>
      <dl className="divide-y rounded-lg border px-3">
        <Row label="Size" value={describePageSize(size)} testId="info-size-name" />
        <Row label="Dimensions" value={formatSize(size, 'mm')} testId="info-dimensions" />
        <Row label="In inches" value={formatSize(size, 'in')} />
        <Row label="Orientation" value={orientationOf(size) === 'landscape' ? 'Landscape' : 'Portrait'} />
        <Row label="Source" value={page.kind === 'blank' ? 'Inserted blank page' : `Original page ${page.sourceIndex + 1}`} />
        {original && page.kind === 'source' && page.resize && <Row label="Original size" value={formatSize(original, 'mm')} />}
        {original && original.rotation !== 0 && <Row label="Rotation" value={`${original.rotation}°`} />}
      </dl>

      <div className="flex flex-col gap-2">
        <Button variant="outline" size="sm" onClick={() => setTab('resize')}>
          <Scaling /> Resize pages…
        </Button>
        {page.kind === 'source' && page.resize && (
          <Button variant="outline" size="sm" onClick={() => resetPageSizes([page.id])}>
            <RotateCcw /> Restore original size
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          className="hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
          onClick={() => requestDelete([page.id])}
          disabled={pages.length <= 1}
        >
          <Trash2 /> Delete this page
        </Button>
      </div>

      {selection.length > 0 && (
        <p className="rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
          {selection.length} page{selection.length === 1 ? '' : 's'} selected. Shift-click for a range, Ctrl/⌘-click to add or
          remove pages.
        </p>
      )}
    </div>
  );
}
