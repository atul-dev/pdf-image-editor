import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { FIXTURE_DIR } from '../fixtures';
import { readZip, type ZipFileEntry } from '../helpers/zip-read';

export const imageFixture = (name: string) => join(FIXTURE_DIR, 'images', name);

export async function openImageTools(page: Page) {
  await page.goto('/#/images');
  await expect(page.getByTestId('image-tools')).toBeVisible();
}

export async function addImages(page: Page, ...names: string[]) {
  await page.getByTestId('image-file-input').setInputFiles(names.map(imageFixture));
}

export async function addFolder(page: Page, name: string) {
  await page.getByTestId('image-folder-input').setInputFiles(imageFixture(name));
}

export const rows = (page: Page) => page.getByTestId('image-row');
export const row = (page: Page, path: string) => page.locator(`[data-testid=image-row][data-path="${path}"]`);

/** Starts the batch and waits until every image is finished. */
export async function compressAll(page: Page, timeout = 60_000) {
  await page.getByTestId('start-batch').click();
  await expect(page.getByTestId('batch-status')).toHaveAttribute('data-phase', 'idle', { timeout });
  await expect(page.getByTestId('stat-remaining')).toHaveText('0', { timeout });
  await expect(page.getByRole('progressbar', { name: 'Batch progress' })).toHaveAttribute('aria-valuenow', '100');
}

export async function downloadZipEntries(page: Page): Promise<{ name: string; entries: ZipFileEntry[]; bytes: Uint8Array }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-zip').click()]);
  const bytes = new Uint8Array(readFileSync(await download.path()));
  return { name: download.suggestedFilename(), entries: readZip(bytes), bytes };
}

export interface DecodedImage {
  width: number;
  height: number;
  mime: string;
  /** RGBA of sampled pixels. */
  pixels: Record<string, [number, number, number, number]>;
}

/** Decodes image bytes in the browser and samples pixels at relative positions. */
export async function decodeImage(
  page: Page,
  bytes: Uint8Array,
  samples: Record<string, [number, number]> = {},
): Promise<DecodedImage> {
  return page.evaluate(
    async ({ data, samples }) => {
      const u8 = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const sig = Array.from(u8.subarray(0, 12));
      const ascii = String.fromCharCode(...sig);
      const mime =
        sig[0] === 0xff && sig[1] === 0xd8
          ? 'image/jpeg'
          : sig[0] === 0x89 && ascii.slice(1, 4) === 'PNG'
            ? 'image/png'
            : ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP'
              ? 'image/webp'
              : 'unknown';
      const bitmap = await createImageBitmap(new Blob([u8]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const pixels: Record<string, number[]> = {};
      for (const [key, [rx, ry]] of Object.entries(samples)) {
        const x = Math.min(bitmap.width - 1, Math.floor(rx * bitmap.width));
        const y = Math.min(bitmap.height - 1, Math.floor(ry * bitmap.height));
        pixels[key] = Array.from(ctx.getImageData(x, y, 1, 1).data);
      }
      return { width: bitmap.width, height: bitmap.height, mime, pixels } as never;
    },
    { data: Buffer.from(bytes).toString('base64'), samples },
  );
}

export const hasExif = (bytes: Uint8Array) => Buffer.from(bytes).includes(Buffer.from('Exif\0\0', 'latin1'));
