/// <reference lib="webworker" />
/**
 * Dedicated worker for CPU-heavy pdf-lib work (parsing, building and validating
 * PDFs) so the UI thread stays responsive. It has no network access needs and
 * makes no requests: it only receives bytes and returns bytes.
 */
import { serializeError } from '@/lib/pdf/errors';
import { analyzePdf } from '@/lib/pdf/pdf-analyzer';
import { buildPdf, verifyPdf } from '@/lib/pdf/pdf-exporter';
import type { WorkerRequest, WorkerResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'analyze') {
      const info = await analyzePdf(message.bytes);
      post({ id: message.id, ok: true, type: 'analyze', info });
    } else {
      const bytes = await buildPdf(message.request);
      await verifyPdf(bytes, message.expectedSizes);
      post({ id: message.id, ok: true, type: 'export', bytes }, [bytes.buffer as ArrayBuffer]);
    }
  } catch (error) {
    post({ id: message.id, ok: false, error: serializeError(error) });
  }
};

function post(response: WorkerResponse, transfer: Transferable[] = []): void {
  self.postMessage(response, transfer);
}
