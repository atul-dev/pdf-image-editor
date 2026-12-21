import { useMemo, useRef, useState } from 'react';
import { Ban, Download, FolderDown, Loader2, Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/file/download';
import { useToastStore } from '@/store/toast-store';
import { downloadZip, saveToFolder } from '../lib/export';
import { computeStats, exportableEntries, useImageStore } from '../store/image-store';

function Stat({ label, value, testId, emphasis }: { label: string; value: string; testId: string; emphasis?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className={`truncate text-sm font-semibold tabular-nums ${emphasis ? 'text-success' : ''}`} data-testid={testId}>
        {value}
      </div>
    </div>
  );
}

const OUTPUT_NAME = 'compressed-images';

export function BatchDashboard() {
  const entries = useImageStore((s) => s.entries);
  const phase = useImageStore((s) => s.phase);
  const support = useImageStore((s) => s.support);
  const lastBatch = useImageStore((s) => s.lastBatch);
  const pausingInFlight = useImageStore((s) => s.pausingInFlight);
  const { start, pause, resume, cancel, requeueAll } = useImageStore.getState();
  const stats = useMemo(() => computeStats(entries), [entries]);
  const pushToast = useToastStore((s) => s.push);
  const [exporting, setExporting] = useState<{ kind: 'zip' | 'folder'; done: number; total: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const current = useMemo(() => entries.filter((e) => e.status === 'processing').map((e) => e.path), [entries]);
  const ready = stats.processed - stats.failed;
  const startable = entries.some((e) => e.status === 'queued' || e.status === 'cancelled');
  const busy = phase !== 'idle';
  const progress = stats.total > 0 ? ((stats.processed + stats.cancelled) / stats.total) * 100 : 0;

  let status: string;
  if (phase === 'running')
    status =
      current.length > 0
        ? `Compressing ${current[0]}${current.length > 1 ? ` and ${current.length - 1} more` : ''}…`
        : 'Compressing…';
  else if (phase === 'paused')
    status = pausingInFlight > 0 || stats.processing > 0 ? 'Pausing after the current images…' : 'Paused';
  else if (phase === 'cancelling') status = 'Cancelling…';
  else if (stats.total === 0) status = 'Add images to start';
  else if (lastBatch?.cancelled) status = `Cancelled — ${ready} image${ready === 1 ? '' : 's'} finished`;
  else if (startable)
    status = `${stats.remaining + stats.cancelled} image${stats.remaining + stats.cancelled === 1 ? '' : 's'} ready to compress`;
  else
    status = `Finished${lastBatch?.finishedAt ? ` in ${((lastBatch.finishedAt - lastBatch.startedAt) / 1000).toFixed(1)} s` : ''}${stats.failed ? ` — ${stats.failed} failed` : ''}`;

  const runExport = async (kind: 'zip' | 'folder') => {
    const files = exportableEntries(useImageStore.getState().entries);
    if (files.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setExporting({ kind, done: 0, total: files.length });
    const onProgress = (done: number, total: number) => setExporting({ kind, done, total });
    try {
      if (kind === 'zip') {
        const parts = await downloadZip(files, OUTPUT_NAME, { signal: controller.signal, onProgress });
        pushToast({
          variant: 'success',
          title: parts > 1 ? `Downloaded ${parts} ZIP archives` : 'ZIP downloaded',
          description: `${files.length} images, folder structure preserved.`,
        });
      } else {
        const folder = await saveToFolder(files, OUTPUT_NAME, { signal: controller.signal, onProgress });
        if (folder)
          pushToast({
            variant: 'success',
            title: `Saved ${files.length} images`,
            description: `Written to the new folder “${folder}”. Your originals were not changed.`,
          });
      }
    } catch (error) {
      if (!controller.signal.aborted)
        pushToast({
          variant: 'error',
          title: kind === 'zip' ? 'Could not create the ZIP' : 'Could not save to the folder',
          description: error instanceof Error ? error.message : String(error),
        });
    } finally {
      abortRef.current = null;
      setExporting(null);
    }
  };

  return (
    <section aria-label="Batch progress" className="space-y-3 border-b bg-workspace px-4 py-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Stat label="Total" value={String(stats.total)} testId="stat-total" />
        <Stat label="Processed" value={String(stats.processed)} testId="stat-processed" />
        <Stat label="Remaining" value={String(stats.remaining)} testId="stat-remaining" />
        <Stat label="Failed" value={String(stats.failed)} testId="stat-failed" />
        <Stat label="Original size" value={formatBytes(stats.originalBytes)} testId="stat-original" />
        <Stat label="Compressed size" value={formatBytes(stats.compressedBytes)} testId="stat-compressed" />
        <Stat
          label="Space saved"
          value={formatBytes(Math.max(0, stats.savedBytes))}
          testId="stat-saved"
          emphasis={stats.savedBytes > 0}
        />
        <Stat
          label="Reduction"
          value={`${stats.reductionPercent.toFixed(1)}%`}
          testId="stat-reduction"
          emphasis={stats.reductionPercent > 0}
        />
      </div>

      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-label="Batch progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm" data-testid="batch-status" data-phase={phase} aria-live="polite">
            {status}
          </p>
          {phase === 'idle' && startable && (
            <Button size="sm" onClick={() => void start()} data-testid="start-batch">
              <Play /> Compress {stats.remaining + stats.cancelled} image{stats.remaining + stats.cancelled === 1 ? '' : 's'}
            </Button>
          )}
          {phase === 'idle' && !startable && stats.total > 0 && (
            <Button size="sm" variant="outline" onClick={requeueAll} data-testid="recompress">
              <RotateCcw /> Recompress with current settings
            </Button>
          )}
          {phase === 'running' && (
            <Button size="sm" variant="outline" onClick={pause} data-testid="pause-batch">
              <Pause /> Pause
            </Button>
          )}
          {phase === 'paused' && (
            <Button size="sm" onClick={resume} data-testid="resume-batch">
              <Play /> Resume
            </Button>
          )}
          {(phase === 'running' || phase === 'paused') && (
            <Button size="sm" variant="outline" onClick={cancel} data-testid="cancel-batch">
              <Ban /> Cancel
            </Button>
          )}
          {phase === 'cancelling' && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        </div>
      </div>

      {ready > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <span className="mr-auto text-xs text-muted-foreground">
            {exporting
              ? `${exporting.kind === 'zip' ? 'Building ZIP' : 'Saving'}… ${exporting.done} / ${exporting.total}`
              : `${ready} compressed image${ready === 1 ? '' : 's'} ready. Originals are never modified.`}
          </span>
          {exporting ? (
            <Button size="sm" variant="ghost" onClick={() => abortRef.current?.abort()}>
              Stop
            </Button>
          ) : (
            <>
              {support?.saveToFolder && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void runExport('folder')}
                  data-testid="save-folder"
                >
                  <FolderDown /> Save to folder
                </Button>
              )}
              <Button size="sm" disabled={busy} onClick={() => void runExport('zip')} data-testid="download-zip">
                <Download /> Download all (ZIP)
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
