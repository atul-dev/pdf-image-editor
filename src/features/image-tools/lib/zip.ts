/**
 * Minimal ZIP writer ("stored" entries, no compression).
 *
 * Images are already compressed, so deflating them again gains next to
 * nothing and costs CPU. Storing them lets the archive be assembled as a Blob
 * made of small headers plus *references* to the existing result Blobs: the
 * image bytes are never copied into one giant buffer, which keeps memory use
 * flat even for thousands of files. Each entry is read once, in chunks, only
 * to compute its CRC-32.
 *
 * Classic ZIP limits (no ZIP64): 65 535 entries and 4 GiB per archive.
 * `planZipParts` splits bigger batches into several archives.
 */

import { crc32 } from './crc32';

export interface ZipEntry {
  /** Relative path with '/' separators. Folders are created implicitly. */
  path: string;
  data: Blob;
  lastModified?: number;
}

export const ZIP_MAX_ENTRIES = 65_535;
export const ZIP_MAX_BYTES = 0xffff_ffff;
/** Room for headers when deciding how to split archives. */
const PART_BYTE_BUDGET = 3.9 * 1024 * 1024 * 1024;
const PART_ENTRY_BUDGET = 60_000;

const encoder = new TextEncoder();

function dosDateTime(ms: number): { time: number; date: number } {
  const d = new Date(ms);
  const year = Math.min(Math.max(d.getFullYear(), 1980), 2107);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

async function blobCrc32(blob: Blob, signal?: AbortSignal): Promise<number> {
  const CHUNK = 8 * 1024 * 1024;
  let crc = 0;
  for (let offset = 0; offset < blob.size; offset += CHUNK) {
    signal?.throwIfAborted();
    crc = crc32(new Uint8Array(await blob.slice(offset, offset + CHUNK).arrayBuffer()), crc);
  }
  return crc;
}

/** Groups entries into archives that each stay within the classic ZIP limits. */
export function planZipParts<T extends { data: { size: number } }>(entries: readonly T[]): T[][] {
  const parts: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const entry of entries) {
    if (entry.data.size > PART_BYTE_BUDGET)
      throw new Error('A single file is larger than 4 GB and cannot be stored in a ZIP archive.');
    if (current.length > 0 && (current.length >= PART_ENTRY_BUDGET || bytes + entry.data.size > PART_BYTE_BUDGET)) {
      parts.push(current);
      current = [];
      bytes = 0;
    }
    current.push(entry);
    bytes += entry.data.size;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

export async function createZip(
  entries: readonly ZipEntry[],
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<Blob> {
  if (entries.length > ZIP_MAX_ENTRIES) throw new Error(`A ZIP archive can hold at most ${ZIP_MAX_ENTRIES} files.`);
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const name = encoder.encode(entry.path);
    const size = entry.data.size;
    const crc = await blobCrc32(entry.data, options.signal);
    const { time, date } = dosDateTime(entry.lastModified ?? Date.now());
    if (offset + 30 + name.length + size > ZIP_MAX_BYTES) throw new Error('The ZIP archive would exceed 4 GB.');

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);

    const header = new Uint8Array(46 + name.length);
    const cv = new DataView(header.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 0x031e, true); // made by: Unix, spec 3.0
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(38, (0o100644 << 16) >>> 0, true); // regular file, rw-r--r--
    cv.setUint32(42, offset, true);
    header.set(name, 46);

    parts.push(local as BlobPart, entry.data);
    central.push(header);
    offset += local.length + size;
    options.onProgress?.(i + 1, entries.length);
  }

  const centralSize = central.reduce((n, h) => n + h.length, 0);
  if (offset + centralSize + 22 > ZIP_MAX_BYTES) throw new Error('The ZIP archive would exceed 4 GB.');
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...(central as BlobPart[]), end as BlobPart], { type: 'application/zip' });
}
