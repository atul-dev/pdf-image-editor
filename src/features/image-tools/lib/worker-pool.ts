/**
 * A fixed set of image workers, one per scheduler slot. Cancelling a job
 * terminates its worker immediately (decoding can't be interrupted otherwise);
 * a fresh worker is created for the next job.
 */

import { compressImage, domBackend } from './encoder';
import type { CompressionSettings, EncodeCapabilities, EncodeOutcome, ImageWorkerResponse } from './types';

export type CompressFn = (
  file: Blob,
  settings: CompressionSettings,
  caps: EncodeCapabilities,
  slot: number,
  signal: AbortSignal,
) => Promise<EncodeOutcome>;

function abortError(): DOMException {
  return new DOMException('Cancelled', 'AbortError');
}

export class ImageWorkerPool {
  private readonly workers = new Map<number, Worker>();
  private nextId = 1;

  readonly compress: CompressFn = (file, settings, capabilities, slot, signal) => {
    if (signal.aborted) return Promise.reject(abortError());
    let worker = this.workers.get(slot);
    if (!worker) {
      worker = new Worker(new URL('../workers/image-worker.ts', import.meta.url), {
        type: 'module',
        name: `image-worker-${slot}`,
      });
      this.workers.set(slot, worker);
    }
    const id = String(this.nextId++);
    const w = worker;
    return new Promise<EncodeOutcome>((resolve, reject) => {
      const cleanup = () => {
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
      };
      const onMessage = (e: MessageEvent<ImageWorkerResponse>) => {
        if (e.data.id !== id) return;
        cleanup();
        if (e.data.ok) resolve(e.data.result);
        else reject(new Error(e.data.error));
      };
      const onError = (e: ErrorEvent) => {
        cleanup();
        e.preventDefault();
        // A crashed worker (e.g. out of memory) is replaced for the next job.
        this.discard(slot);
        reject(new Error('The image worker stopped unexpectedly (the image may be too large for available memory).'));
      };
      const onAbort = () => {
        cleanup();
        this.discard(slot);
        reject(abortError());
      };
      w.addEventListener('message', onMessage);
      w.addEventListener('error', onError);
      signal.addEventListener('abort', onAbort);
      w.postMessage({ id, file, settings, capabilities });
    });
  };

  private discard(slot: number): void {
    this.workers.get(slot)?.terminate();
    this.workers.delete(slot);
  }

  dispose(): void {
    for (const slot of [...this.workers.keys()]) this.discard(slot);
  }
}

/** Fallback for browsers without OffscreenCanvas: same encoder on the main thread. */
export const compressOnMainThread: CompressFn = async (file, settings, capabilities, _slot, signal) => {
  signal.throwIfAborted();
  const result = await compressImage(file, settings, capabilities, domBackend);
  signal.throwIfAborted();
  return result;
};
