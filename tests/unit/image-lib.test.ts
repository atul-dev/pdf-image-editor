import { describe, expect, it } from 'vitest';
import { detectFormat, resolveOutput, sniffFormat } from '@/features/image-tools/lib/formats';
import {
  applyPreset,
  DEFAULT_SETTINGS,
  pngColorsForQuality,
  PRESETS,
  targetDimensions,
} from '@/features/image-tools/lib/presets';
import { normalizePath, replaceExtension, UniquePathAllocator } from '@/features/image-tools/lib/paths';
import { extractExifSegment, insertExifSegment, resetOrientation, transplantExif } from '@/features/image-tools/lib/exif';
import {
  hasStrippableMetadata,
  readOrientation,
  stripJpegMetadata,
  stripPngMetadata,
  webpHasMetadata,
} from '@/features/image-tools/lib/metadata';
import { collectFromFileList } from '@/features/image-tools/lib/file-collector';
import { crc32 } from '@/features/image-tools/lib/crc32';
// @ts-expect-error: plain ESM script without type declarations
import { exifSegment, withExif } from '../../scripts/generate-image-fixtures.mjs';

const makeExif = exifSegment as (o?: { orientation?: number; make?: string }) => Buffer;
const addExif = withExif as (jpeg: Buffer, segment: Buffer) => Buffer;

/** A structurally valid minimal JPEG: SOI, APP0 JFIF, DQT stub, SOS, data, EOI. */
function fakeJpeg(): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const dqt = Buffer.from([0xff, 0xdb, 0x00, 0x04, 0x00, 0x01]);
  const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x0a]), Buffer.from('comment!')]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x02, 1, 2, 3, 4, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, dqt, com, sos]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
}
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('formats', () => {
  it('detects formats by extension, then MIME type', () => {
    expect(detectFormat({ name: 'a.JPG', type: '' })).toBe('jpeg');
    expect(detectFormat({ name: 'a.jpeg', type: '' })).toBe('jpeg');
    expect(detectFormat({ name: 'b.png', type: '' })).toBe('png');
    expect(detectFormat({ name: 'c.webp', type: '' })).toBe('webp');
    expect(detectFormat({ name: 'd.avif', type: '' })).toBe('avif');
    expect(detectFormat({ name: 'noext', type: 'image/png' })).toBe('png');
    expect(detectFormat({ name: 'e.gif', type: 'image/gif' })).toBeNull();
    expect(detectFormat({ name: 'f.txt', type: 'text/plain' })).toBeNull();
  });

  it('sniffs the real format from the file signature', () => {
    expect(sniffFormat(fakeJpeg())).toBe('jpeg');
    expect(sniffFormat(PNG_SIG)).toBe('png');
    expect(sniffFormat(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('webp');
    expect(sniffFormat(Buffer.from('\0\0\0\x1cftypavif', 'latin1'))).toBe('avif');
    expect(sniffFormat(Buffer.from('hello world!'))).toBeNull();
  });

  it('resolves output formats with graceful fallbacks', () => {
    expect(resolveOutput('png', 'original', true)).toEqual({ format: 'png', note: undefined });
    expect(resolveOutput('png', 'jpeg', true).format).toBe('jpeg');
    expect(resolveOutput('jpeg', 'webp', true).format).toBe('webp');
    expect(resolveOutput('avif', 'original', true).format).toBe('webp');
    expect(resolveOutput('avif', 'original', true).note).toMatch(/AVIF/);
    expect(resolveOutput('avif', 'original', false).format).toBe('jpeg');
    expect(resolveOutput('webp', 'original', false)).toMatchObject({ format: 'jpeg', note: expect.stringMatching(/WebP/) });
  });
});

describe('presets and dimensions', () => {
  it('defaults to Balanced, original format, metadata stripped', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      preset: 'balanced',
      outputFormat: 'original',
      quality: 0.8,
      stripMetadata: true,
      keepOriginalIfLarger: true,
    });
    expect(applyPreset(DEFAULT_SETTINGS, 'max')).toMatchObject({
      preset: 'max',
      quality: PRESETS.max.settings.quality,
      maxWidth: 1920,
    });
    expect(applyPreset(DEFAULT_SETTINGS, 'high')).toMatchObject({ preserveDimensions: true });
  });

  it('only ever shrinks, preserving the aspect ratio', () => {
    const limits = { preserveDimensions: false, maxWidth: 1920, maxHeight: 1920 };
    expect(targetDimensions(6000, 4000, limits)).toEqual({ width: 1920, height: 1280 });
    expect(targetDimensions(4000, 6000, limits)).toEqual({ width: 1280, height: 1920 });
    expect(targetDimensions(800, 600, limits)).toEqual({ width: 800, height: 600 });
    expect(targetDimensions(10000, 10, limits)).toEqual({ width: 1920, height: 2 });
    expect(targetDimensions(100000, 1, limits)).toEqual({ width: 1920, height: 1 });
    expect(targetDimensions(6000, 4000, { ...limits, preserveDimensions: true })).toEqual({ width: 6000, height: 4000 });
    expect(targetDimensions(3000, 1000, { preserveDimensions: false, maxWidth: 4000, maxHeight: 500 })).toEqual({
      width: 1500,
      height: 500,
    });
  });

  it('maps quality to a PNG palette size', () => {
    expect(pngColorsForQuality(0.95)).toBe(0);
    expect(pngColorsForQuality(0.8)).toBe(256);
    expect(pngColorsForQuality(0.6)).toBe(128);
    expect(pngColorsForQuality(0.2)).toBe(64);
  });
});

describe('paths', () => {
  it('normalizes relative paths safely', () => {
    expect(normalizePath('\\photos\\2024\\a.jpg')).toBe('photos/2024/a.jpg');
    expect(normalizePath('../../etc/./x.png')).toBe('etc/x.png');
    expect(normalizePath('a/b:c?.jpg')).toBe('a/b_c_.jpg');
  });

  it('replaces extensions only in the file name', () => {
    expect(replaceExtension('dir.v2/photo.png', 'webp')).toBe('dir.v2/photo.webp');
    expect(replaceExtension('dir.v2/noext', 'jpg')).toBe('dir.v2/noext.jpg');
  });

  it('gives duplicates unique names, case-insensitively', () => {
    const a = new UniquePathAllocator();
    expect(a.allocate('photo.jpg')).toBe('photo.jpg');
    expect(a.allocate('photo.jpg')).toBe('photo (2).jpg');
    expect(a.allocate('PHOTO.jpg')).toBe('PHOTO (3).jpg');
    expect(a.allocate('x/photo.jpg')).toBe('x/photo.jpg');
    expect(a.allocate('photo (2).jpg')).toBe('photo (2) (2).jpg');
    a.reset();
    expect(a.allocate('photo.jpg')).toBe('photo.jpg');
  });
});

describe('EXIF and metadata', () => {
  it('extracts, re-inserts and resets orientation of EXIF', () => {
    const jpeg = addExif(fakeJpeg(), makeExif({ orientation: 6 }));
    const seg = extractExifSegment(jpeg)!;
    expect(seg).not.toBeNull();
    expect(readOrientation(seg)).toBe(6);
    expect(resetOrientation(seg)).toBe(true);
    expect(readOrientation(seg)).toBe(1);
    const out = transplantExif(jpeg, fakeJpeg());
    expect(readOrientation(extractExifSegment(out))).toBe(1);
    expect(Buffer.from(out).includes(Buffer.from('TestCam'))).toBe(true);
    // Inserted after the JFIF segment.
    expect(out[2]).toBe(0xff);
    expect(out[3]).toBe(0xe0);
    expect(extractExifSegment(fakeJpeg())).toBeNull();
    expect(transplantExif(fakeJpeg(), fakeJpeg())).toEqual(fakeJpeg());
    expect(insertExifSegment(fakeJpeg(), seg).length).toBe(fakeJpeg().length + seg.length);
  });

  it('strips JPEG metadata losslessly but refuses rotated images', () => {
    const jpeg = addExif(fakeJpeg(), makeExif());
    const stripped = stripJpegMetadata(jpeg)!;
    expect(extractExifSegment(stripped)).toBeNull();
    expect(Buffer.from(stripped).includes(Buffer.from('comment!'))).toBe(false);
    expect(Buffer.from(stripped).includes(Buffer.from([0xff, 0xdb]))).toBe(true); // tables kept
    expect(Buffer.from(stripped).subarray(-10)).toEqual(Buffer.from([0xff, 0xda, 0x00, 0x02, 1, 2, 3, 4, 0xff, 0xd9]));
    expect(stripJpegMetadata(addExif(fakeJpeg(), makeExif({ orientation: 3 })))).toBeNull();
    expect(stripJpegMetadata(Buffer.from('nope'))).toBeNull();
    expect(hasStrippableMetadata(jpeg, 'jpeg')).toBe(true);
    expect(hasStrippableMetadata(stripped, 'jpeg')).toBe(false);
  });

  it('strips PNG text chunks and detects WebP metadata', () => {
    const ihdr = pngChunk('IHDR', Buffer.alloc(13));
    const png = Buffer.concat([
      PNG_SIG,
      ihdr,
      pngChunk('tEXt', Buffer.from('Author\0me')),
      pngChunk('IDAT', Buffer.alloc(5)),
      pngChunk('IEND', Buffer.alloc(0)),
    ]);
    const stripped = stripPngMetadata(png)!;
    expect(Buffer.from(stripped).includes(Buffer.from('tEXt'))).toBe(false);
    expect(Buffer.from(stripped).includes(Buffer.from('IDAT'))).toBe(true);
    expect(hasStrippableMetadata(stripped, 'png')).toBe(false);
    const withExifChunk = Buffer.concat([PNG_SIG, ihdr, pngChunk('eXIf', Buffer.alloc(8)), pngChunk('IEND', Buffer.alloc(0))]);
    expect(stripPngMetadata(withExifChunk)).toBeNull();

    const riff = (chunks: Buffer[]) => Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'), ...chunks]);
    const chunk = (t: string, n: number) => {
      const h = Buffer.from(`${t}\0\0\0\0`, 'latin1');
      h.writeUInt32LE(n, 4);
      return Buffer.concat([h, Buffer.alloc(n + (n & 1))]);
    };
    expect(webpHasMetadata(riff([chunk('VP8X', 10), chunk('VP8 ', 7)]))).toBe(false);
    expect(webpHasMetadata(riff([chunk('VP8X', 10), chunk('VP8 ', 7), chunk('EXIF', 12)]))).toBe(true);
  });
});

describe('file collection', () => {
  const file = (name: string, relative = '') =>
    Object.assign(new File([new Uint8Array(4)], name), { webkitRelativePath: relative });

  it('keeps folder paths, skips unsupported and hidden files', () => {
    const result = collectFromFileList([
      file('a.jpg', 'Trip/a.jpg'),
      file('b.png', 'Trip/day 2/b.png'),
      file('notes.txt', 'Trip/notes.txt'),
      file('.DS_Store', 'Trip/.DS_Store'),
      file('c.webp', 'Trip/.thumbnails/c.webp'),
      file('d.avif'),
    ]);
    expect(result.files.map((f) => [f.path, f.format])).toEqual([
      ['Trip/a.jpg', 'jpeg'],
      ['Trip/day 2/b.png', 'png'],
      ['d.avif', 'avif'],
    ]);
    expect(result.skipped).toBe(1);
  });
});

describe('crc32', () => {
  it('matches the standard check value and works incrementally', () => {
    const data = new TextEncoder().encode('123456789');
    expect(crc32(data)).toBe(0xcbf43926);
    expect(crc32(data.subarray(4), crc32(data.subarray(0, 4)))).toBe(0xcbf43926);
  });
});
