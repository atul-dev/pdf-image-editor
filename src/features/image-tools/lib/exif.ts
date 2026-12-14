/**
 * Minimal JPEG metadata handling for "keep metadata" mode.
 *
 * Canvas re-encoding drops all metadata. When the user keeps metadata for a
 * JPEG → JPEG conversion, the original EXIF (APP1) segment is copied into the
 * new file. Because the browser already applied the EXIF orientation while
 * decoding, the Orientation tag is reset to 1 (otherwise viewers would rotate
 * the image a second time). Pixel-dimension tags may be stale after resizing;
 * viewers use the real JPEG dimensions.
 */

/** Returns the complete APP1 "Exif" segment (marker included), or null. */
export function extractExifSegment(jpeg: Uint8Array): Uint8Array | null {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= jpeg.length) {
    if (jpeg[offset] !== 0xff) return null;
    const marker = jpeg[offset + 1]!;
    if (marker === 0xd9 || marker === 0xda) return null; // EOI / start of scan: no more metadata
    const length = (jpeg[offset + 2]! << 8) | jpeg[offset + 3]!;
    if (length < 2 || offset + 2 + length > jpeg.length) return null;
    if (
      marker === 0xe1 &&
      jpeg[offset + 4] === 0x45 && // E
      jpeg[offset + 5] === 0x78 && // x
      jpeg[offset + 6] === 0x69 && // i
      jpeg[offset + 7] === 0x66 // f
    ) {
      return jpeg.slice(offset, offset + 2 + length);
    }
    offset += 2 + length;
  }
  return null;
}

/** Sets EXIF Orientation (tag 0x0112 in IFD0) to 1, in place. Returns true if found. */
export function resetOrientation(segment: Uint8Array): boolean {
  const tiff = 10; // FF E1 len(2) "Exif\0\0"
  if (segment.length < tiff + 8) return false;
  const little = segment[tiff] === 0x49;
  const view = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
  const u16 = (o: number) => view.getUint16(o, little);
  const u32 = (o: number) => view.getUint32(o, little);
  const ifd0 = tiff + u32(tiff + 4);
  if (ifd0 + 2 > segment.length) return false;
  const count = u16(ifd0);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > segment.length) return false;
    if (u16(entry) === 0x0112) {
      view.setUint16(entry + 8, 1, little);
      return true;
    }
  }
  return false;
}

/** Inserts an APP1 segment right after SOI (and after JFIF APP0 if present). */
export function insertExifSegment(jpeg: Uint8Array, segment: Uint8Array): Uint8Array {
  let insertAt = 2;
  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) insertAt = 4 + ((jpeg[4]! << 8) | jpeg[5]!);
  const out = new Uint8Array(jpeg.length + segment.length);
  out.set(jpeg.subarray(0, insertAt), 0);
  out.set(segment, insertAt);
  out.set(jpeg.subarray(insertAt), insertAt + segment.length);
  return out;
}

export function transplantExif(original: Uint8Array, encoded: Uint8Array): Uint8Array {
  const segment = extractExifSegment(original);
  if (!segment) return encoded;
  resetOrientation(segment);
  return insertExifSegment(encoded, segment);
}
