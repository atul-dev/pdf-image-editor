/* global OffscreenCanvas */
// Generates the image fixtures for the Image Tools end-to-end tests.
// Images are drawn and encoded by a real browser (Playwright Chromium), so no
// image library is needed. Output: tests/fixtures/generated/images/
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
const OUT = join(ROOT, 'generated', 'images');

/** Builds an EXIF APP1 segment with Make, Model and Orientation tags (little endian). */
export function exifSegment({ orientation = 1, make = 'TestCam', model = 'Model X' } = {}) {
  const ascii = (s) => [...Buffer.from(`${s}\0`, 'latin1')];
  const entries = 3;
  const ifdSize = 2 + entries * 12 + 4;
  const dataStart = 8 + ifdSize;
  const makeBytes = ascii(make);
  const modelBytes = ascii(model);
  const tiff = Buffer.alloc(dataStart + makeBytes.length + modelBytes.length);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(entries, 8);
  const entry = (i, tag, type, count, value) => {
    const o = 10 + i * 12;
    tiff.writeUInt16LE(tag, o);
    tiff.writeUInt16LE(type, o + 2);
    tiff.writeUInt32LE(count, o + 4);
    if (type === 3) tiff.writeUInt16LE(value, o + 8);
    else tiff.writeUInt32LE(value, o + 8);
  };
  entry(0, 0x010f, 2, makeBytes.length, dataStart);
  entry(1, 0x0110, 2, modelBytes.length, dataStart + makeBytes.length);
  entry(2, 0x0112, 3, 1, orientation);
  tiff.writeUInt32LE(0, 10 + entries * 12);
  Buffer.from(makeBytes).copy(tiff, dataStart);
  Buffer.from(modelBytes).copy(tiff, dataStart + makeBytes.length);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.alloc(4);
  header.writeUInt16BE(0xffe1, 0);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

/** Inserts an APP1 segment after SOI / JFIF APP0. */
export function withExif(jpeg, segment) {
  let at = 2;
  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) at = 4 + jpeg.readUInt16BE(4);
  return Buffer.concat([jpeg.subarray(0, at), segment, jpeg.subarray(at)]);
}

async function render(page, spec) {
  const base64 = await page.evaluate(async ({ width, height, type, quality, kind, seed }) => {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    let s = seed;
    const rand = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    if (kind === 'photo') {
      // Photo-like: gradients, shapes and noise (hard to compress, like real photos).
      const g = ctx.createLinearGradient(0, 0, width, height);
      g.addColorStop(0, '#2d6cdf');
      g.addColorStop(0.5, '#f2c14e');
      g.addColorStop(1, '#d1495b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = `hsla(${rand() * 360}, 70%, 50%, 0.5)`;
        ctx.beginPath();
        ctx.arc(rand() * width, rand() * height, rand() * width * 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      const img = ctx.getImageData(0, 0, width, height);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (rand() - 0.5) * 40;
        img.data[i] += n;
        img.data[i + 1] += n;
        img.data[i + 2] += n;
      }
      ctx.putImageData(img, 0, 0);
      // An arrow pointing up in the top-left corner, to check orientation.
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width * 0.25, height * 0.25);
    } else if (kind === 'transparent') {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(220, 20, 20, 1)';
      ctx.fillRect(width / 4, height / 4, width / 2, height / 2);
    } else if (kind === 'graphic') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `hsl(${rand() * 360}, 80%, 55%)`;
        ctx.fillRect(rand() * width, rand() * height, rand() * 200, rand() * 200);
      }
      const g = ctx.createRadialGradient(width / 2, height / 2, 10, width / 2, height / 2, width / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.4)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
    const blob = await canvas.convertToBlob({ type, quality });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }, spec);
  return Buffer.from(base64, 'base64');
}

export async function generateImageFixtures() {
  rmSync(OUT, { recursive: true, force: true });
  const write = (path, bytes) => {
    mkdirSync(dirname(join(OUT, path)), { recursive: true });
    writeFileSync(join(OUT, path), bytes);
  };
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const photo = (w, h, seed, quality = 0.95) => render(page, { width: w, height: h, type: 'image/jpeg', quality, kind: 'photo', seed });

    // Nested folder with mixed formats, an unsupported file and a hidden file.
    write('album/beach.jpg', withExif(await photo(1600, 1200, 1), exifSegment()));
    write('album/2024/summer/mountain.jpeg', await photo(1200, 1600, 2));
    write('album/2024/logo.png', await render(page, { width: 900, height: 600, type: 'image/png', kind: 'graphic', seed: 3 }));
    write('album/2024/sunset.webp', await render(page, { width: 1400, height: 900, type: 'image/webp', quality: 0.98, kind: 'photo', seed: 4 }));
    write('album/notes.txt', Buffer.from('not an image'));
    write('album/.DS_Store', Buffer.from('hidden'));
    copyFileSync(join(ROOT, 'static', 'gradient.avif'), join(OUT, 'album', '2024', 'gradient.avif'));

    // Same file name in two folders (duplicate output names when added as files).
    write('dup-a/photo.jpg', await photo(800, 600, 5));
    write('dup-b/photo.jpg', await photo(800, 600, 6));

    write('transparent.png', await render(page, { width: 400, height: 300, type: 'image/png', kind: 'transparent', seed: 7 }));
    // 24-megapixel photo.
    write('large.jpg', await photo(6000, 4000, 8, 0.92));
    // 400×200 pixels stored with EXIF orientation 6 (displayed rotated: 200×400).
    write('rotated.jpg', withExif(await photo(400, 200, 9), exifSegment({ orientation: 6 })));
    // Already heavily compressed: re-encoding at high quality would make it bigger.
    write('already-small.jpg', await photo(640, 480, 10, 0.3));
    write('corrupt.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]));
    write('fake.png', Buffer.from('This is a text file with an image extension.'));

    // A folder of many images for batch, cancel and memory tests.
    const small = await photo(640, 480, 11, 0.95);
    for (let i = 0; i < 120; i++) write(`many/set-${Math.floor(i / 40)}/img-${String(i).padStart(3, '0')}.jpg`, small);
  } finally {
    await browser.close();
  }
  return OUT;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(await generateImageFixtures());
}
