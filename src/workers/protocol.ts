import type { SerializedError } from '@/lib/pdf/errors';
import type { ExportRequest } from '@/lib/pdf/pdf-exporter';
import type { Size, SourceDocumentInfo } from '@/types/document';

export type WorkerRequest =
  | { id: number; type: 'analyze'; bytes: Uint8Array }
  | { id: number; type: 'export'; request: ExportRequest; expectedSizes: Size[] };

export type WorkerResponse =
  | { id: number; ok: true; type: 'analyze'; info: SourceDocumentInfo }
  | { id: number; ok: true; type: 'export'; bytes: Uint8Array }
  | { id: number; ok: false; error: SerializedError };
