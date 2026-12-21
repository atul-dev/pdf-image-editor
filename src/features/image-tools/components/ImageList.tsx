import { useRef } from 'react';
import { AlertCircle, Ban, CheckCircle2, Circle, Download, Loader2, MinusCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { formatBytes } from '@/lib/file/download';
import { useVirtualList } from '@/hooks/useVirtualList';
import { cn } from '@/utils/cn';
import { baseName, downloadBlob } from '../lib/export';
import { useImageStore, type ImageEntry } from '../store/image-store';
import type { JobStatus } from '../lib/types';

export const IMAGE_ROW_HEIGHT = 56;

const STATUS: Record<JobStatus, { label: string; icon: React.ReactNode; className: string }> = {
  queued: { label: 'Waiting', icon: <Circle />, className: 'text-muted-foreground' },
  processing: { label: 'Compressing', icon: <Loader2 className="animate-spin" />, className: 'text-primary' },
  done: { label: 'Done', icon: <CheckCircle2 />, className: 'text-success' },
  kept: { label: 'Original kept', icon: <MinusCircle />, className: 'text-muted-foreground' },
  error: { label: 'Failed', icon: <AlertCircle />, className: 'text-destructive' },
  cancelled: { label: 'Cancelled', icon: <Ban />, className: 'text-muted-foreground' },
};

function Row({ entry, index, canRemove }: { entry: ImageEntry; index: number; canRemove: boolean }) {
  const removeEntry = useImageStore((s) => s.removeEntry);
  const status = STATUS[entry.status];
  const result = entry.result;
  const reduction = result ? (1 - result.blob.size / entry.file.size) * 100 : 0;
  const detail = entry.error ?? result?.note;

  return (
    <div
      role="row"
      aria-rowindex={index + 1}
      style={{ height: IMAGE_ROW_HEIGHT }}
      data-testid="image-row"
      data-status={entry.status}
      data-path={entry.path}
      data-output={entry.outputPath ?? ''}
      className="flex items-center gap-3 border-b px-4 text-sm"
    >
      <span role="cell" className={cn('flex w-28 shrink-0 items-center gap-1.5 text-xs [&_svg]:size-4', status.className)}>
        {status.icon}
        {status.label}
      </span>
      <div role="cell" className="min-w-0 flex-1">
        <div className="truncate font-medium" title={entry.path}>
          {baseName(entry.path)}
        </div>
        <div
          className={cn('truncate text-xs', entry.error ? 'text-destructive' : 'text-muted-foreground')}
          title={detail ?? entry.path}
        >
          {detail ?? (entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : ' ')}
        </div>
      </div>
      <div role="cell" className="hidden w-32 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:block">
        {result &&
          (result.width !== result.originalWidth
            ? `${result.originalWidth}×${result.originalHeight} → ${result.width}×${result.height}`
            : `${result.width}×${result.height}`)}
      </div>
      <div role="cell" className="w-40 shrink-0 text-right text-xs tabular-nums">
        {result ? (
          <>
            <span className="text-muted-foreground">{formatBytes(entry.file.size)} → </span>
            <span className="font-medium">{formatBytes(result.blob.size)}</span>
            <div
              className={cn(
                'text-[11px]',
                reduction > 0.05 ? 'text-success' : reduction < -0.05 ? 'text-warning' : 'text-muted-foreground',
              )}
              data-testid="row-reduction"
            >
              {reduction > 0.05
                ? `−${reduction.toFixed(1)}%`
                : reduction < -0.05
                  ? `+${(-reduction).toFixed(1)}% larger`
                  : 'same size'}
            </div>
          </>
        ) : (
          <span className="text-muted-foreground">{formatBytes(entry.file.size)}</span>
        )}
      </div>
      <div role="cell" className="flex w-16 shrink-0 justify-end gap-0.5">
        {result && entry.outputPath && (
          <Tooltip content={`Download ${baseName(entry.outputPath)}`}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Download ${baseName(entry.outputPath)}`}
              onClick={() => downloadBlob(result.blob, baseName(entry.outputPath!))}
            >
              <Download />
            </Button>
          </Tooltip>
        )}
        {canRemove && entry.status !== 'processing' && (
          <Tooltip content="Remove from list">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${baseName(entry.path)}`}
              onClick={() => removeEntry(entry.id)}
            >
              <X />
            </Button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

/** Virtualized: only visible rows are mounted, so thousands of images stay fast. */
export function ImageList() {
  const entries = useImageStore((s) => s.entries);
  const idle = useImageStore((s) => s.phase === 'idle');
  const ref = useRef<HTMLDivElement>(null);
  const { start, end, paddingTop, paddingBottom } = useVirtualList(ref, entries.length, IMAGE_ROW_HEIGHT, 8);

  return (
    <div
      ref={ref}
      role="table"
      aria-label="Images"
      aria-rowcount={entries.length}
      data-testid="image-list"
      className="min-h-0 flex-1 overflow-y-auto bg-card"
    >
      <div role="rowgroup" style={{ paddingTop, paddingBottom }}>
        {entries.slice(start, end).map((entry, i) => (
          <Row key={entry.id} entry={entry} index={start + i} canRemove={idle} />
        ))}
      </div>
    </div>
  );
}
