/**
 * Lossless metadata removal, used when an original file is kept (because
 * re-encoding would make it bigger) but the user asked to strip metadata.
 * Returns null when the file can't be cleaned losslessly and safely; the
 * caller then uses the re-encoded image instead.
 */

import { extractExifSegment } from './exif';

/** Reads the EXIF orientation (1–8) from an APP1 segment; 1 if absent. */
export function readOrientation(segment: Uint8Array | null): number {
  if (!segment || segment.length < 18) return 1;
  const tiff = 10;
  const little = segment[tiff] === 0x49;
  const view = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
  const ifd0 = tiff + view.getUint32(tiff + 4, little);
  if (ifd0 + 2 > segment.length) return 1;
  const count = view.getUint16(ifd0, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > segment.length) return 1;
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
  }
  return 1;
}

/**
 * Removes APP1 (EXIF/XMP), APP13 (IPTC/Photoshop) and COM segments. Keeps
 * JFIF (APP0), ICC colour profiles (APP2) and Adobe (APP14), which affect how
 * colours are displayed. Refuses rotated images: their pixels rely on the
 * EXIF orientation tag that would be removed.
 */
export function stripJpegMetadata(jpeg: Uint8Array): Uint8Array | null {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  if (readOrientation(extractExifSegment(jpeg)) !== 1) return null;
  const parts: Uint8Array[] = [jpeg.subarray(0, 2)];
  let offset = 2;
  while (offset + 4 <= jpeg.length) {
    if (jpeg[offset] !== 0xff) return null;
    const marker = jpeg[offset + 1]!;
    if (marker === 0xda) {
      parts.push(jpeg.subarray(offset)); // scan data and everything after
      return concat(parts);
    }
    const length = (jpeg[offset + 2]! << 8) | jpeg[offset + 3]!;
    if (length < 2 || offset + 2 + length > jpeg.length) return null;
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!drop) parts.push(jpeg.subarray(offset, offset + 2 + length));
    offset += 2 + length;
  }
  return null;
}

const PNG_METADATA_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf']);

/** Removes text, time and EXIF chunks from a PNG. Refuses PNGs with an eXIf chunk (may hold orientation). */
export function stripPngMetadata(png: Uint8Array): Uint8Array | null {
  if (png.length < 8 || png[0] !== 0x89 || png[1] !== 0x50) return null;
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = ((png[offset]! << 24) | (png[offset + 1]! << 16) | (png[offset + 2]! << 8) | png[offset + 3]!) >>> 0;
    const type = String.fromCharCode(png[offset + 4]!, png[offset + 5]!, png[offset + 6]!, png[offset + 7]!);
    const end = offset + 12 + length;
    if (end > png.length) return null;
    if (type === 'eXIf') return null;
    if (!PNG_METADATA_CHUNKS.has(type)) parts.push(png.subarray(offset, end));
    offset = end;
    if (type === 'IEND') return concat(parts);
  }
  return null;
}

/** True if the bytes contain metadata this module would strip. */
export function hasStrippableMetadata(bytes: Uint8Array, format: 'jpeg' | 'png' | 'webp' | 'avif'): boolean {
  if (format === 'jpeg') {
    const stripped = stripJpegMetadata(bytes);
    return stripped === null || stripped.length !== bytes.length;
  }
  if (format === 'png') {
    const stripped = stripPngMetadata(bytes);
    return stripped === null || stripped.length !== bytes.length;
  }
  if (format === 'webp') return webpHasMetadata(bytes);
  return true; // AVIF (ISOBMFF) boxes are not inspected: assume metadata may be present
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** True if a WebP container has EXIF or XMP chunks. */
export function webpHasMetadata(webp: Uint8Array): boolean {
  if (webp.length < 12) return false;
  let offset = 12;
  while (offset + 8 <= webp.length) {
    const type = String.fromCharCode(webp[offset]!, webp[offset + 1]!, webp[offset + 2]!, webp[offset + 3]!);
    if (type === 'EXIF' || type === 'XMP ') return true;
    const size = (webp[offset + 4]! | (webp[offset + 5]! << 8) | (webp[offset + 6]! << 16) | (webp[offset + 7]! << 24)) >>> 0;
    offset += 8 + size + (size & 1);
  }
  return false;
}
