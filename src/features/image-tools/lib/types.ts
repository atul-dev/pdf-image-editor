/** Shared types of the Image Tools module. */

export type InputFormat = 'jpeg' | 'png' | 'webp' | 'avif';
/** `original` keeps the input format where the browser can encode it. */
export type OutputFormat = 'original' | 'jpeg' | 'webp';
export type PresetId = 'balanced' | 'high' | 'max' | 'custom';

export interface CompressionSettings {
  preset: PresetId;
  outputFormat: OutputFormat;
  /** 0.1 – 1. Used by JPEG/WebP encoders and to choose PNG palette size. */
  quality: number;
  /** When true, images are never resized. */
  preserveDimensions: boolean;
  /** Longest-edge limits in pixels (only shrinks, never enlarges). */
  maxWidth: number;
  maxHeight: number;
  /** Remove EXIF/metadata. When false, EXIF is kept for JPEG → JPEG. */
  stripMetadata: boolean;
  /** Fill for transparent pixels when the output format has no alpha (JPEG). */
  jpegBackground: string;
  /** Keep the original bytes if re-encoding would not make the file smaller. */
  keepOriginalIfLarger: boolean;
}

/** A file queued for compression. `path` is the relative path incl. folders. */
export interface ImageJob {
  id: string;
  file: File;
  path: string;
  format: InputFormat;
}

export type JobStatus = 'queued' | 'processing' | 'done' | 'kept' | 'error' | 'cancelled';

export interface EncodeCapabilities {
  /** Canvas can produce WebP (false in some Safari versions). */
  webpEncode: boolean;
}

export interface EncodeOutcome {
  blob: Blob;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  mimeType: string;
  /** True when the original bytes (possibly with metadata removed) were kept. */
  kept: boolean;
  note?: string;
}

/** Request/response protocol of the image worker. */
export interface ImageWorkerRequest {
  id: string;
  file: Blob;
  settings: CompressionSettings;
  capabilities: EncodeCapabilities;
}
export type ImageWorkerResponse = { id: string; ok: true; result: EncodeOutcome } | { id: string; ok: false; error: string };
