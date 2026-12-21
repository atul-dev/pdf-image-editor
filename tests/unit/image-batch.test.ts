import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BatchScheduler, defaultConcurrency } from '@/features/image-tools/lib/scheduler';
import { createZip, planZipParts } from '@/features/image-tools/lib/zip';
import {
  computeStats,
  exportableEntries,
  resetImageStore,
  setCompressorForTests,
  useImageStore,
} from '@/features/image-tools/store/image-store';
import type { CompressFn } from '@/features/image-tools/lib/worker-pool';
import { readZip } from '../helpers/zip-read';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('BatchScheduler', () => {
  it('bounds concurrency and isolates errors', async () => {
    let active = 0;
    let peak = 0;
    const settled: string[] = [];
    const done = deferred<void>();
    const s = new BatchScheduler<number, number>(
      3,
      async (n) => {
        active++;
        peak = Math.max(peak, active);
        await tick();
        active--;
        if (n === 4) throw new Error('boom');
        return n * 2;
      },
      { onSettled: (n, o) => settled.push(o.ok ? `${n}:${o.value}` : `${n}:${o.error}`), onIdle: () => done.resolve() },
    );
    s.add([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    await done.promise;
    expect(peak).toBe(3);
    expect(settled).toHaveLength(10);
    expect(settled).toContain('4:boom');
    expect(settled).toContain('10:20');
  });

  it('pauses, resumes, accepts new jobs while running and cancels', async () => {
    const gates = new Map<number, ReturnType<typeof deferred<number>>>();
    const started: number[] = [];
    const outcomes: string[] = [];
    const s = new BatchScheduler<number, number>(
      2,
      (n, _slot, signal) => {
        started.push(n);
        const d = deferred<number>();
        gates.set(n, d);
        signal.addEventListener('abort', () => d.reject(new Error('aborted')));
        return d.promise;
      },
      { onSettled: (n, o) => outcomes.push(`${n}:${o.ok ? 'ok' : o.cancelled ? 'cancelled' : 'error'}`) },
    );
    s.add([1, 2, 3, 4]);
    expect(started).toEqual([1, 2]);
    s.pause();
    gates.get(1)!.resolve(1);
    await tick();
    expect(started).toEqual([1, 2]); // paused: nothing new starts
    s.resume();
    expect(started).toEqual([1, 2, 3]);
    s.add([5]);
    const notStarted = s.cancel();
    expect(notStarted).toEqual([4, 5]);
    await tick();
    expect(outcomes).toEqual(['1:ok', '2:cancelled', '3:cancelled']);
    expect(s.activeCount).toBe(0);
    expect(() => s.add([6])).toThrow();
  });

  it('chooses a sensible worker count', () => {
    expect(defaultConcurrency({ hardwareConcurrency: 16 })).toBe(4);
    expect(defaultConcurrency({ hardwareConcurrency: 2 })).toBe(1);
    expect(defaultConcurrency({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(2);
    expect(defaultConcurrency({})).toBe(3);
  });
});

describe('ZIP writer', () => {
  it('writes a valid archive with nested folders and UTF-8 names', async () => {
    const files = [
      { path: 'album/2024/a.jpg', data: new Blob([new Uint8Array([1, 2, 3])]) },
      { path: 'album/b (2).png', data: new Blob(['hello']) },
      { path: 'fotos/café ☕.webp', data: new Blob([new Uint8Array(70_000).fill(9)]) },
    ];
    const progress = vi.fn();
    const zip = new Uint8Array(await (await createZip(files, { onProgress: progress })).arrayBuffer());
    const entries = readZip(zip);
    expect(entries.map((e) => e.path)).toEqual(files.map((f) => f.path));
    expect(Array.from(entries[0]!.data)).toEqual([1, 2, 3]);
    expect(new TextDecoder().decode(entries[1]!.data)).toBe('hello');
    expect(entries[2]!.data.length).toBe(70_000);
    expect(progress).toHaveBeenLastCalledWith(3, 3);
  });

  it('is accepted by an independent unzip implementation', async () => {
    const zip = await createZip([{ path: 'dir/x.txt', data: new Blob(['independent check']) }]);
    const path = `${process.env.TMPDIR ?? '/tmp'}/zip-check-${process.pid}.zip`;
    (await import('node:fs')).writeFileSync(path, new Uint8Array(await zip.arrayBuffer()));
    let python = true;
    try {
      execFileSync('python3', ['--version']);
    } catch {
      python = false;
    }
    if (!python) return;
    const out = execFileSync('python3', [
      '-I',
      '-c',
      'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print(z.read("dir/x.txt").decode())',
      path,
    ]).toString();
    expect(out.trim().split('\n')).toEqual(['None', 'independent check']);
  });

  it('can be cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createZip([{ path: 'a', data: new Blob(['x']) }], { signal: controller.signal })).rejects.toThrow();
  });

  it('splits batches that exceed ZIP limits into parts', () => {
    const big = { data: { size: 1.5 * 1024 ** 3 } };
    expect(planZipParts([big, big, big, big]).map((p) => p.length)).toEqual([2, 2]);
    const many = Array.from({ length: 130_000 }, () => ({ data: { size: 10 } }));
    expect(planZipParts(many).map((p) => p.length)).toEqual([60_000, 60_000, 10_000]);
    expect(planZipParts([])).toEqual([]);
    expect(() => planZipParts([{ data: { size: 5 * 1024 ** 3 } }])).toThrow(/4 GB/);
  });
});

describe('image store', () => {
  afterEach(() => {
    setCompressorForTests(null);
    resetImageStore();
  });

  const collected = (path: string, size = 1000) => ({
    file: new File([new Uint8Array(size)], path.split('/').pop()!),
    path,
    format: (path.endsWith('.png') ? 'png' : 'jpeg') as 'png' | 'jpeg',
  });

  const fakeCompressor =
    (fail?: (file: Blob) => boolean): CompressFn =>
    async (file) => {
      await tick();
      if (fail?.(file)) throw new Error('decode failed');
      return {
        blob: new Blob([new Uint8Array(Math.floor(file.size / 4))]),
        width: 10,
        height: 10,
        originalWidth: 10,
        originalHeight: 10,
        mimeType: 'image/jpeg',
        kept: false,
      };
    };

  async function runBatch() {
    useImageStore.setState({ support: { workers: true, webpEncode: true, saveToFolder: false, folderInput: true } });
    await useImageStore.getState().start();
    await vi.waitFor(() => expect(useImageStore.getState().phase).toBe('idle'), { timeout: 5000 });
  }

  it('processes a batch, assigns unique output paths and computes statistics', async () => {
    setCompressorForTests(fakeCompressor((f) => f.size === 999));
    useImageStore
      .getState()
      .addFiles(
        [
          collected('a/photo.jpg'),
          collected('b/photo.jpg'),
          collected('photo.png'),
          collected('photo.jpg'),
          collected('photo.jpg'),
          collected('bad.jpg', 999),
        ],
        2,
      );
    useImageStore.getState().updateSettings({ outputFormat: 'webp' });
    await runBatch();
    const { entries, skipped } = useImageStore.getState();
    expect(skipped).toBe(2);
    expect(entries.map((e) => e.outputPath)).toEqual([
      'a/photo.webp',
      'b/photo.webp',
      'photo.webp',
      'photo (2).webp',
      'photo (3).webp',
      'bad.webp',
    ]);
    expect(entries.map((e) => e.status)).toEqual(['done', 'done', 'done', 'done', 'done', 'error']);
    const stats = computeStats(entries);
    expect(stats).toMatchObject({
      total: 6,
      processed: 6,
      failed: 1,
      remaining: 0,
      originalBytes: 5999,
      completedOriginalBytes: 5000,
      compressedBytes: 1250,
      savedBytes: 3750,
    });
    expect(stats.reductionPercent).toBeCloseTo(75);
    expect(exportableEntries(entries)).toHaveLength(5);
  });

  it('reports "pausing" until in-flight images finish, then shows their results', async () => {
    const gates: (() => void)[] = [];
    setCompressorForTests(
      () =>
        new Promise((resolve) =>
          gates.push(() =>
            resolve({
              blob: new Blob([new Uint8Array(10)]),
              width: 1,
              height: 1,
              originalWidth: 1,
              originalHeight: 1,
              mimeType: 'image/jpeg',
              kept: false,
            }),
          ),
        ),
    );
    useImageStore.getState().addFiles([collected('a.jpg'), collected('b.jpg'), collected('c.jpg')], 0);
    useImageStore.setState({ support: { workers: true, webpEncode: true, saveToFolder: false, folderInput: true } });
    await useImageStore.getState().start();
    useImageStore.getState().pause();
    expect(useImageStore.getState().phase).toBe('paused');
    expect(useImageStore.getState().pausingInFlight).toBe(2); // test concurrency is 2
    gates.shift()!();
    await tick();
    expect(useImageStore.getState().pausingInFlight).toBe(1);
    gates.shift()!();
    await vi.waitFor(() => expect(useImageStore.getState().entries.filter((e) => e.status === 'done')).toHaveLength(2));
    expect(useImageStore.getState().pausingInFlight).toBe(0);
    expect(useImageStore.getState().entries[2]!.status).toBe('queued'); // nothing new started while paused
    useImageStore.getState().resume();
    gates.shift()!();
    await vi.waitFor(() => expect(useImageStore.getState().phase).toBe('idle'));
    expect(computeStats(useImageStore.getState().entries).processed).toBe(3);
  });

  it('keeps the original extension spelling when the format is unchanged', async () => {
    setCompressorForTests(fakeCompressor());
    useImageStore.getState().addFiles([collected('Photos/IMG.JPEG')], 0);
    await runBatch();
    expect(useImageStore.getState().entries[0]!.outputPath).toBe('Photos/IMG.JPEG');
  });

  it('marks the batch as custom when a preset value is edited and locks nothing while idle', () => {
    useImageStore.getState().selectPreset('max');
    expect(useImageStore.getState().settings.preset).toBe('max');
    useImageStore.getState().updateSettings({ quality: 0.5 });
    expect(useImageStore.getState().settings.preset).toBe('custom');
    useImageStore.getState().updateSettings({ stripMetadata: false });
    expect(useImageStore.getState().settings.preset).toBe('custom');
  });

  it('clears the list and resets duplicate numbering', async () => {
    setCompressorForTests(fakeCompressor());
    useImageStore.getState().addFiles([collected('x.jpg'), collected('x.jpg')], 0);
    await runBatch();
    useImageStore.getState().clear();
    expect(useImageStore.getState().entries).toHaveLength(0);
    useImageStore.getState().addFiles([collected('x.jpg')], 0);
    await runBatch();
    expect(useImageStore.getState().entries[0]!.outputPath).toBe('x.jpg');
  });
});

describe('dependencies', () => {
  it('has no missing, invalid or conflicting dependencies', () => {
    // `npm ls` exits non-zero on missing/invalid/extraneous packages or peer conflicts.
    const out = execFileSync('npm', ['ls', '--all', '--json'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    expect(JSON.parse(out).problems ?? []).toEqual([]);
  }, 60_000);

  it('ships a single copy of React, pdf-lib, PDF.js and the image libraries', () => {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version: string }> };
    for (const name of ['react', 'react-dom', 'pdf-lib', 'pdfjs-dist', 'upng-js', 'pako', 'zustand']) {
      const copies = Object.keys(lock.packages).filter(
        (p) => p === `node_modules/${name}` || p.endsWith(`/node_modules/${name}`),
      );
      expect(copies, name).toHaveLength(1);
    }
  });
});
