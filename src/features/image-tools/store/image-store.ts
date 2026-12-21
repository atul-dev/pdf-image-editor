/**
 * State of the Image Tools section. Isolated from the PDF editor's stores.
 *
 * Progress updates from workers are batched and flushed at most every 100 ms,
 * so batches of thousands of images don't re-render the list per image.
 */

import { create } from 'zustand';
import { applyPreset, DEFAULT_SETTINGS } from '../lib/presets';
import { EXTENSION, resolveOutput } from '../lib/formats';
import { replaceExtension, UniquePathAllocator } from '../lib/paths';
import { BatchScheduler, defaultConcurrency } from '../lib/scheduler';
import { compressOnMainThread, ImageWorkerPool, type CompressFn } from '../lib/worker-pool';
import { detectImageSupport, type ImageToolsSupport } from '../lib/capabilities';
import type { CollectedFile } from '../lib/file-collector';
import type { CompressionSettings, EncodeOutcome, InputFormat, JobStatus, PresetId } from '../lib/types';

export interface ImageEntry {
  id: string;
  file: File;
  /** Relative input path (folders included). */
  path: string;
  format: InputFormat;
  status: JobStatus;
  /** Unique relative output path, assigned when the image is queued for compression. */
  outputPath?: string;
  result?: EncodeOutcome;
  error?: string;
}

export type BatchPhase = 'idle' | 'running' | 'paused' | 'cancelling';

export interface ImageToolsState {
  entries: ImageEntry[];
  settings: CompressionSettings;
  phase: BatchPhase;
  /** While paused: images still being finished by the workers (0 = fully paused). */
  pausingInFlight: number;
  /** Files dropped/selected that aren't supported images. */
  skipped: number;
  support: ImageToolsSupport | null;
  lastBatch: { startedAt: number; finishedAt: number | null; cancelled: boolean } | null;

  addFiles(files: readonly CollectedFile[], skipped: number): void;
  removeEntry(id: string): void;
  clear(): void;
  updateSettings(patch: Partial<CompressionSettings>): void;
  selectPreset(preset: Exclude<PresetId, 'custom'>): void;
  start(): Promise<void>;
  /** Puts finished images back in the queue so they're compressed with the current settings. */
  requeueAll(): void;
  pause(): void;
  resume(): void;
  cancel(): void;
}

let nextId = 1;
let scheduler: BatchScheduler<string, EncodeOutcome> | null = null;
let pool: ImageWorkerPool | null = null;
const allocator = new UniquePathAllocator();
/** Test hook: replaces the compressor (default: worker pool, or main thread fallback). */
let compressOverride: CompressFn | null = null;
export function setCompressorForTests(fn: CompressFn | null): void {
  compressOverride = fn;
}

// --- batched updates ------------------------------------------------------
const pending = new Map<string, Partial<ImageEntry>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function queueUpdate(id: string, patch: Partial<ImageEntry>): void {
  pending.set(id, { ...pending.get(id), ...patch });
  flushTimer ??= setTimeout(flushUpdates, 100);
}

function flushUpdates(): void {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  if (pending.size === 0) return;
  const updates = new Map(pending);
  pending.clear();
  useImageStore.setState((s) => ({ entries: s.entries.map((e) => (updates.has(e.id) ? { ...e, ...updates.get(e.id) } : e)) }));
}

function outputPathFor(entry: ImageEntry, settings: CompressionSettings, webpEncode: boolean): string {
  const { format } = resolveOutput(entry.format, settings.outputFormat, webpEncode);
  // Keep the original extension spelling (e.g. ".jpeg") when the format is unchanged.
  const originalExt = /\.([^./]+)$/.exec(entry.path)?.[1];
  const ext = format === entry.format && originalExt ? originalExt : EXTENSION[format];
  // An image resumed after a cancel keeps the path it was already given.
  if (entry.outputPath && entry.outputPath.endsWith(`.${ext}`)) return entry.outputPath;
  return allocator.allocate(replaceExtension(entry.path, ext));
}

function finishBatch(cancelled: boolean): void {
  flushUpdates();
  scheduler = null;
  pool?.dispose();
  pool = null;
  const last = useImageStore.getState().lastBatch;
  useImageStore.setState({
    phase: 'idle',
    pausingInFlight: 0,
    lastBatch: last ? { ...last, finishedAt: Date.now(), cancelled } : null,
  });
}

export const useImageStore = create<ImageToolsState>()((set, get) => ({
  entries: [],
  settings: DEFAULT_SETTINGS,
  phase: 'idle',
  pausingInFlight: 0,
  skipped: 0,
  support: null,
  lastBatch: null,

  addFiles(files, skipped) {
    const added: ImageEntry[] = files.map((f) => ({
      id: `img-${nextId++}`,
      file: f.file,
      path: f.path,
      format: f.format,
      status: 'queued',
    }));
    set((s) => ({ entries: [...s.entries, ...added], skipped: s.skipped + skipped }));
    // Images added while a batch runs join it.
    if (scheduler && added.length > 0) enqueue(added.map((e) => e.id));
  },

  removeEntry(id) {
    const entry = get().entries.find((e) => e.id === id);
    if (!entry || entry.status === 'processing') return;
    if (entry.status === 'queued' && get().phase !== 'idle') return;
    set((s) => ({ entries: s.entries.filter((e) => e.id !== id) }));
  },

  clear() {
    if (get().phase !== 'idle') return;
    pending.clear();
    allocator.reset();
    set({ entries: [], skipped: 0, lastBatch: null });
  },

  updateSettings(patch) {
    const preset =
      'quality' in patch || 'maxWidth' in patch || 'maxHeight' in patch || 'preserveDimensions' in patch
        ? 'custom'
        : get().settings.preset;
    set((s) => ({ settings: { ...s.settings, preset, ...patch } }));
  },

  selectPreset(preset) {
    set((s) => ({ settings: applyPreset(s.settings, preset) }));
  },

  async start() {
    if (get().phase !== 'idle') return;
    // Images left over from a cancelled batch are picked up again.
    const ids = get()
      .entries.filter((e) => e.status === 'queued' || e.status === 'cancelled')
      .map((e) => e.id);
    if (ids.length === 0) return;
    const support = get().support ?? (await detectImageSupport());
    set({ support, phase: 'running', lastBatch: { startedAt: Date.now(), finishedAt: null, cancelled: false } });

    let compress: CompressFn;
    let concurrency: number;
    if (compressOverride) {
      compress = compressOverride;
      concurrency = 2;
    } else if (support.workers) {
      pool = new ImageWorkerPool();
      compress = pool.compress;
      concurrency = defaultConcurrency();
    } else {
      compress = compressOnMainThread;
      concurrency = 1;
    }

    const byId = (id: string) => get().entries.find((e) => e.id === id);
    scheduler = new BatchScheduler<string, EncodeOutcome>(
      concurrency,
      (id, slot, signal) => {
        const entry = byId(id);
        if (!entry) throw new Error('Removed');
        // Settings are captured per batch: changing them mid-batch is disabled in the UI.
        return compress(entry.file, get().settings, { webpEncode: support.webpEncode }, slot, signal);
      },
      {
        onStart: (id) => queueUpdate(id, { status: 'processing' }),
        onSettled: (id, outcome) => {
          if (outcome.ok)
            queueUpdate(id, { status: outcome.value.kept ? 'kept' : 'done', result: outcome.value, error: undefined });
          else queueUpdate(id, { status: outcome.cancelled ? 'cancelled' : 'error', error: outcome.error });
          if (get().phase === 'paused') {
            // Show results immediately while pausing, so "Paused" never appears before the last result.
            flushUpdates();
            set({ pausingInFlight: scheduler?.activeCount ?? 0 });
          }
        },
        onIdle: () => finishBatch(false),
      },
    );
    enqueue(ids);
  },

  requeueAll() {
    if (get().phase !== 'idle') return;
    flushUpdates();
    allocator.reset();
    set((s) => ({
      entries: s.entries.map((e) => ({
        ...e,
        status: 'queued' as const,
        result: undefined,
        error: undefined,
        outputPath: undefined,
      })),
      lastBatch: null,
    }));
  },

  pause() {
    if (get().phase !== 'running' || !scheduler) return;
    scheduler.pause();
    flushUpdates();
    set({ phase: 'paused', pausingInFlight: scheduler.activeCount });
  },

  resume() {
    if (get().phase !== 'paused' || !scheduler) return;
    set({ phase: 'running', pausingInFlight: 0 });
    scheduler.resume();
  },

  cancel() {
    const s = scheduler;
    if (!s || get().phase === 'cancelling') return;
    set({ phase: 'cancelling' });
    for (const id of s.cancel()) queueUpdate(id, { status: 'cancelled', error: 'Cancelled' });
    const wait = () => (s.activeCount === 0 ? finishBatch(true) : setTimeout(wait, 20));
    wait();
  },
}));

function enqueue(ids: string[]): void {
  const { settings, support, entries } = useImageStore.getState();
  const index = new Map(entries.map((e) => [e.id, e]));
  for (const id of ids) {
    const entry = index.get(id);
    if (entry)
      queueUpdate(id, {
        status: 'queued',
        error: undefined,
        outputPath: outputPathFor(entry, settings, support?.webpEncode ?? false),
      });
  }
  flushUpdates();
  scheduler?.add(ids);
}

export interface BatchStats {
  total: number;
  processed: number;
  remaining: number;
  failed: number;
  cancelled: number;
  processing: number;
  /** Size of all images in the list. */
  originalBytes: number;
  /** Original size of the images that have a result. */
  completedOriginalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  /** Reduction over completed images, 0–100. */
  reductionPercent: number;
}

export function computeStats(entries: readonly ImageEntry[]): BatchStats {
  const stats: BatchStats = {
    total: entries.length,
    processed: 0,
    remaining: 0,
    failed: 0,
    cancelled: 0,
    processing: 0,
    originalBytes: 0,
    completedOriginalBytes: 0,
    compressedBytes: 0,
    savedBytes: 0,
    reductionPercent: 0,
  };
  for (const e of entries) {
    stats.originalBytes += e.file.size;
    if (e.result) {
      stats.processed += 1;
      stats.completedOriginalBytes += e.file.size;
      stats.compressedBytes += e.result.blob.size;
    } else if (e.status === 'error') {
      stats.processed += 1;
      stats.failed += 1;
    } else if (e.status === 'cancelled') stats.cancelled += 1;
    else {
      stats.remaining += 1;
      if (e.status === 'processing') stats.processing += 1;
    }
  }
  stats.savedBytes = stats.completedOriginalBytes - stats.compressedBytes;
  stats.reductionPercent = stats.completedOriginalBytes > 0 ? (stats.savedBytes / stats.completedOriginalBytes) * 100 : 0;
  return stats;
}

/** Entries with a result, as export entries (unique output paths). */
export function exportableEntries(entries: readonly ImageEntry[]): { path: string; data: Blob; lastModified: number }[] {
  return entries
    .filter((e) => e.result && e.outputPath)
    .map((e) => ({ path: e.outputPath!, data: e.result!.blob, lastModified: e.file.lastModified || Date.now() }));
}

/** Test helper. */
export function resetImageStore(): void {
  scheduler?.cancel();
  scheduler = null;
  pool?.dispose();
  pool = null;
  pending.clear();
  allocator.reset();
  useImageStore.setState({ entries: [], settings: DEFAULT_SETTINGS, phase: 'idle', skipped: 0, lastBatch: null });
}
