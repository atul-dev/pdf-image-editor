import type { InputFormat, OutputFormat } from './types';

/** To add a format: extend InputFormat, add it here, and teach `resolveOutput` how to encode it. */
const BY_EXTENSION: Record<string, InputFormat> = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  jfif: 'jpeg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
};

const BY_MIME: Record<string, InputFormat> = {
  'image/jpeg': 'jpeg',
  'image/pjpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export const MIME: Record<InputFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

export const EXTENSION: Record<InputFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif' };

export const ACCEPT_ATTRIBUTE = '.jpg,.jpeg,.jpe,.jfif,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif';

export function extensionOf(name: string): string {
  const m = /\.([^./\\]+)$/.exec(name);
  return m ? m[1]!.toLowerCase() : '';
}

/** Identifies supported images by extension, falling back to the MIME type. */
export function detectFormat(file: { name: string; type: string }): InputFormat | null {
  return BY_EXTENSION[extensionOf(file.name)] ?? BY_MIME[file.type.toLowerCase()] ?? null;
}

/** Detects the real format from the first bytes (files can have the wrong extension). */
export function sniffFormat(bytes: Uint8Array): InputFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /avi[fs]/.test(ascii(8, 12))) return 'avif';
  return null;
}

export interface ResolvedOutput {
  format: Exclude<InputFormat, 'avif'>;
  note?: string;
}

/**
 * Chooses the encoder for an input. Browsers can't encode AVIF from a canvas,
 * and some (Safari) can't encode WebP, so those fall back gracefully.
 */
export function resolveOutput(input: InputFormat, requested: OutputFormat, webpEncode: boolean): ResolvedOutput {
  let wanted: InputFormat = requested === 'original' ? input : requested;
  let note: string | undefined;
  if (wanted === 'avif') {
    wanted = webpEncode ? 'webp' : 'jpeg';
    note = `AVIF can't be encoded in the browser; saved as ${wanted === 'webp' ? 'WebP' : 'JPEG'}.`;
  }
  if (wanted === 'webp' && !webpEncode) {
    wanted = 'jpeg';
    note = "This browser can't encode WebP; saved as JPEG.";
  }
  return { format: wanted as ResolvedOutput['format'], note };
}

export function outputLabel(format: OutputFormat): string {
  return format === 'original' ? 'Original format' : format === 'jpeg' ? 'JPEG' : 'WebP';
}
