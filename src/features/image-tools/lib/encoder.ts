/**
 * Compresses one image. Runs inside the image worker (OffscreenCanvas) or, in
 * browsers without OffscreenCanvas, on the main thread (HTMLCanvasElement).
 * Everything happens in memory; nothing is sent anywhere.
 */

import UPNG from 'upng-js';
import { MIME, resolveOutput, sniffFormat } from './formats';
import { transplantExif } from './exif';
import { hasStrippableMetadata, stripJpegMetadata, stripPngMetadata } from './metadata';
import { pngColorsForQuality, targetDimensions } from './presets';
import type { CompressionSettings, EncodeCapabilities, EncodeOutcome, InputFormat } from './types';

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export interface CanvasBackend {
  createCanvas(width: number, height: number): AnyCanvas;
  toBlob(canvas: AnyCanvas, type: string, quality?: number): Promise<Blob>;
}

export const offscreenBackend: CanvasBackend = {
  createCanvas: (w, h) => new OffscreenCanvas(w, h),
  toBlob: (canvas, type, quality) => (canvas as OffscreenCanvas).convertToBlob({ type, quality }),
};

export const domBackend: CanvasBackend = {
  createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  },
  toBlob: (canvas, type, quality) =>
    new Promise((resolve, reject) =>
      (canvas as HTMLCanvasElement).toBlob(
        (b) => (b ? resolve(b) : reject(new Error('The browser could not encode the image.'))),
        type,
        quality,
      ),
    ),
};

/** Largest canvas area browsers reliably support (16384 × 16384). */
export const MAX_PIXELS = 268_435_456;

export class ImageProcessingError extends Error {}

const FORMAT_NAMES: Record<InputFormat, string> = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP', avif: 'AVIF' };

export async function compressImage(
  file: Blob,
  settings: CompressionSettings,
  capabilities: EncodeCapabilities,
  backend: CanvasBackend,
): Promise<EncodeOutcome> {
  if (file.size === 0) throw new ImageProcessingError('The file is empty.');
  // The first 128 KB hold the signature and any EXIF segment (max 64 KB).
  const head = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer());
  const format = sniffFormat(head);
  if (!format) throw new ImageProcessingError('Not a JPEG, PNG, WebP or AVIF image (the file content does not match).');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ImageProcessingError(
      format === 'avif'
        ? 'This browser cannot decode AVIF images, or the file is damaged.'
        : `The ${FORMAT_NAMES[format]} file could not be decoded; it may be damaged.`,
    );
  }

  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  const { width, height } = targetDimensions(originalWidth, originalHeight, settings);
  if (width * height > MAX_PIXELS) {
    bitmap.close();
    throw new ImageProcessingError(
      `The image is too large to process (${originalWidth} × ${originalHeight}). Set a maximum size to shrink it.`,
    );
  }
  const output = resolveOutput(format, settings.outputFormat, capabilities.webpEncode);
  const mimeType = MIME[output.format];

  let encoded: Blob;
  try {
    const canvas = backend.createCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: output.format !== 'jpeg' }) as Ctx2D | null;
    if (!ctx) throw new ImageProcessingError('Not enough memory to process this image.');
    if (output.format === 'jpeg') {
      // JPEG has no transparency: composite onto the chosen background.
      ctx.fillStyle = settings.jpegBackground;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    if (output.format === 'png') {
      const colors = pngColorsForQuality(settings.quality);
      if (colors === 0) {
        encoded = await backend.toBlob(canvas, 'image/png');
      } else {
        const pixels = ctx.getImageData(0, 0, width, height);
        const png = UPNG.encode([pixels.data.buffer as ArrayBuffer], width, height, colors);
        encoded = new Blob([png], { type: 'image/png' });
      }
    } else {
      encoded = await backend.toBlob(canvas, mimeType, settings.quality);
    }
    // Free canvas memory promptly (matters for large images).
    canvas.width = 1;
    canvas.height = 1;
  } catch (error) {
    bitmap.close();
    if (error instanceof ImageProcessingError) throw error;
    throw new ImageProcessingError('The browser ran out of memory or could not encode this image.');
  }
  if (encoded.type && encoded.type !== mimeType) throw new ImageProcessingError(`This browser cannot encode ${mimeType}.`);

  if (output.format === 'jpeg' && format === 'jpeg' && !settings.stripMetadata) {
    encoded = new Blob([transplantExif(head, new Uint8Array(await encoded.arrayBuffer())) as BlobPart], { type: mimeType });
  }

  const unchangedShape = output.format === format && width === originalWidth && height === originalHeight;
  let note = output.note;
  if (!settings.stripMetadata && output.format !== 'jpeg' && !(unchangedShape && encoded.size >= file.size)) {
    note = joinNotes(note, 'Metadata is only kept for JPEG output.');
  }
  if (settings.keepOriginalIfLarger && unchangedShape && encoded.size >= file.size) {
    const kept = await keepOriginal(file, format, settings.stripMetadata);
    if (kept && kept.size <= encoded.size) {
      return {
        blob: kept,
        width,
        height,
        originalWidth,
        originalHeight,
        mimeType: MIME[format],
        kept: true,
        note: joinNotes(note, 'Already optimized: the original was kept because re-encoding would not make it smaller.'),
      };
    }
  }
  return {
    blob: new Blob([encoded], { type: mimeType }),
    width,
    height,
    originalWidth,
    originalHeight,
    mimeType,
    kept: false,
    note,
  };
}

/** Returns the original (metadata stripped if requested), or null if that can't be done safely. */
async function keepOriginal(file: Blob, format: InputFormat, strip: boolean): Promise<Blob | null> {
  if (!strip) return file;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasStrippableMetadata(bytes, format)) return file;
  const cleaned = format === 'jpeg' ? stripJpegMetadata(bytes) : format === 'png' ? stripPngMetadata(bytes) : null;
  return cleaned ? new Blob([cleaned as BlobPart], { type: MIME[format] }) : null;
}

function joinNotes(a: string | undefined, b: string): string {
  return a ? `${a} ${b}` : b;
}
