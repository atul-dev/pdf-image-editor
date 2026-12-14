/**
 * Promise-based client for the PDF worker. Falls back to running the same
 * code on the main thread when module workers are unavailable (old browsers,
 * test environments).
 */
import type { Size, SourceDocumentInfo } from '@/types/document';
import type { WorkerRequest, WorkerResponse } from '@/workers/protocol';
import { deserializeError } from './errors';
import type { ExportRequest } from './pdf-exporter';

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: unknown) => void };

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../../workers/pdf-worker.ts', import.meta.url), { type: 'module', name: 'pdf-worker' });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      entry.resolve(event.data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      // The worker could not start or crashed: fail in-flight requests and use the fallback from now on.
      workerFailed = true;
      worker?.terminate();
      worker = null;
      const error = new Error('The background PDF processor stopped unexpectedly (possibly out of memory).');
      for (const entry of pending.values()) entry.reject(error);
      pending.clear();
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function request(message: DistributiveOmit<WorkerRequest, 'id'>): Promise<WorkerResponse> | null {
  const w = getWorker();
  if (!w) return null;
  const id = nextId++;
  return new Promise<WorkerResponse>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ ...message, id } as WorkerRequest);
  });
}

function unwrap<T extends 'analyze' | 'export'>(
  response: WorkerResponse,
  type: T,
): Extract<WorkerResponse, { ok: true; type: T }> {
  if (!response.ok) throw deserializeError(response.error);
  if (response.type !== type) throw new Error('Unexpected response from PDF worker.');
  return response as Extract<WorkerResponse, { ok: true; type: T }>;
}

/** Parses the PDF and reads page geometry. `bytes` is copied, never transferred. */
export async function analyzeInBackground(bytes: Uint8Array): Promise<SourceDocumentInfo> {
  const pendingResponse = request({ type: 'analyze', bytes });
  if (!pendingResponse) {
    const { analyzePdf } = await import('./pdf-analyzer');
    return analyzePdf(bytes);
  }
  return unwrap(await pendingResponse, 'analyze').info;
}

/** Builds and validates the output PDF. */
export async function exportInBackground(req: ExportRequest, expectedSizes: Size[]): Promise<Uint8Array> {
  const pendingResponse = request({ type: 'export', request: req, expectedSizes });
  if (!pendingResponse) {
    const { buildPdf, verifyPdf } = await import('./pdf-exporter');
    const bytes = await buildPdf(req);
    await verifyPdf(bytes, expectedSizes);
    return bytes;
  }
  return unwrap(await pendingResponse, 'export').bytes;
}

/** Testing hook. */
export function disableWorkerForTests(): void {
  workerFailed = true;
}
