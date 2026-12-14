import { crc32 } from 'node:zlib';

export interface ZipFileEntry {
  path: string;
  data: Uint8Array;
}

/**
 * Independent ZIP reader for tests (stored and verified entries only). Parses
 * the central directory, checks local headers and verifies each CRC-32 with
 * Node's zlib implementation.
 */
export function readZip(zip: Uint8Array): ZipFileEntry[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('No end of central directory record');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipFileEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('Bad central directory header');
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const path = decoder.decode(zip.subarray(offset + 46, offset + 46 + nameLength));
    if (method !== 0) throw new Error(`Unexpected compression method ${method}`);
    if (view.getUint32(local, true) !== 0x04034b50) throw new Error('Bad local header');
    const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = zip.subarray(dataStart, dataStart + size);
    if (crc32(data) !== crc) throw new Error(`CRC mismatch for ${path}`);
    entries.push({ path, data });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
