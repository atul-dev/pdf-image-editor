import { statSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { expectMainPageRendered, openFixture } from './helpers';
import {
  addFolder,
  addImages,
  compressAll,
  decodeImage,
  downloadZipEntries,
  hasExif,
  imageFixture,
  openImageTools,
  row,
  rows,
} from './image-helpers';

test.describe('Image Tools', () => {
  test('navigation keeps the PDF editor intact', async ({ page }) => {
    await page.goto('/');
    await openFixture(page, 'three-pages.pdf', 3);
    await expectMainPageRendered(page);

    await page
      .getByRole('navigation', { name: 'Tools' })
      .getByRole('link', { name: /Image Tools/ })
      .click();
    await expect(page).toHaveURL(/#\/images$/);
    await expect(page.getByTestId('image-tools')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('link', { name: /Image Tools/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page
      .getByRole('navigation', { name: 'Tools' })
      .getByRole('link', { name: /PDF Tools/ })
      .click();
    await expect(page.getByTestId('page-count')).toHaveText('3 pages');
    await expectMainPageRendered(page);

    // Browser back/forward moves between the sections.
    await page.goBack();
    await expect(page.getByTestId('image-tools')).toBeVisible();
    await page.goForward();
    await expect(page.getByTestId('page-count')).toHaveText('3 pages');
  });

  test('compresses a nested folder and downloads a ZIP with the same structure', async ({ page }) => {
    await openImageTools(page);
    await addFolder(page, 'album');
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByTestId('skipped-count')).toContainText('1 unsupported file skipped');
    await expect(page.getByTestId('stat-total')).toHaveText('5');

    await compressAll(page);
    await expect(page.getByTestId('stat-processed')).toHaveText('5');
    await expect(page.getByTestId('stat-failed')).toHaveText('0');
    await expect(row(page, 'album/beach.jpg')).toHaveAttribute('data-status', 'done');
    await expect(page.getByTestId('stat-reduction')).not.toHaveText('0.0%');

    const { name, entries } = await downloadZipEntries(page);
    expect(name).toBe('compressed-images.zip');
    expect(entries.map((e) => e.path).sort()).toEqual([
      'album/2024/gradient.webp',
      'album/2024/logo.png',
      'album/2024/summer/mountain.jpeg',
      'album/2024/sunset.webp',
      'album/beach.jpg',
    ]);
    const byPath = Object.fromEntries(entries.map((e) => [e.path, e.data]));

    // Formats are kept; AVIF (which browsers can't encode) becomes WebP.
    const beach = await decodeImage(page, byPath['album/beach.jpg']!);
    expect(beach).toMatchObject({ mime: 'image/jpeg', width: 1600, height: 1200 });
    expect(byPath['album/beach.jpg']!.length).toBeLessThan(statSync(imageFixture('album/beach.jpg')).size);
    // EXIF is removed by default.
    expect(hasExif(byPath['album/beach.jpg']!)).toBe(false);
    expect((await decodeImage(page, byPath['album/2024/logo.png']!)).mime).toBe('image/png');
    expect((await decodeImage(page, byPath['album/2024/sunset.webp']!)).mime).toBe('image/webp');
    expect(await decodeImage(page, byPath['album/2024/gradient.webp']!)).toMatchObject({
      mime: 'image/webp',
      width: 320,
      height: 240,
    });
    expect(byPath['album/2024/logo.png']!.length).toBeLessThan(statSync(imageFixture('album/2024/logo.png')).size);
  });

  test('converts to WebP and JPEG, filling transparency with the chosen background', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'transparent.png', 'album/beach.jpg');
    await page.getByLabel('Format').selectOption('webp');
    await compressAll(page);
    let { entries } = await downloadZipEntries(page);
    expect(entries.map((e) => e.path).sort()).toEqual(['beach.webp', 'transparent.webp']);
    const webp = await decodeImage(page, entries.find((e) => e.path === 'transparent.webp')!.data, {
      corner: [0.02, 0.02],
      center: [0.5, 0.5],
    });
    expect(webp.mime).toBe('image/webp');
    expect(webp.pixels.corner![3]).toBe(0); // transparency survives in WebP

    await page.getByTestId('recompress').click();
    await page.getByLabel('Format').selectOption('jpeg');
    await page.getByLabel('JPEG background for transparency').fill('#00ff00');
    await compressAll(page);
    ({ entries } = await downloadZipEntries(page));
    expect(entries.map((e) => e.path).sort()).toEqual(['beach.jpg', 'transparent.jpg']);
    const jpeg = await decodeImage(page, entries.find((e) => e.path === 'transparent.jpg')!.data, {
      corner: [0.02, 0.02],
      center: [0.5, 0.5],
    });
    expect(jpeg.mime).toBe('image/jpeg');
    const [r, g, b] = jpeg.pixels.corner!;
    expect(g).toBeGreaterThan(230);
    expect(r).toBeLessThan(30);
    expect(b).toBeLessThan(30);
    expect(jpeg.pixels.center![0]).toBeGreaterThan(190); // red square
    expect(jpeg.pixels.center![1]).toBeLessThan(60);
  });

  test('gives duplicate file names unique output names', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'dup-a/photo.jpg', 'dup-b/photo.jpg');
    await expect(rows(page)).toHaveCount(2);
    await compressAll(page);
    const outputs = await rows(page).evaluateAll((els) => els.map((el) => el.getAttribute('data-output')));
    expect(outputs).toEqual(['photo.jpg', 'photo (2).jpg']);
    const { entries } = await downloadZipEntries(page);
    expect(entries.map((e) => e.path)).toEqual(['photo.jpg', 'photo (2).jpg']);
    expect(Buffer.from(entries[0]!.data).equals(Buffer.from(entries[1]!.data))).toBe(false);
  });

  test('resizes large images to the preset limits, preserving aspect ratio, and never enlarges', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'large.jpg', 'transparent.png');
    await compressAll(page); // Balanced: max 3840 px
    await expect(row(page, 'large.jpg')).toContainText('6000×4000 → 3840×2560');
    let { entries } = await downloadZipEntries(page);
    expect(await decodeImage(page, entries.find((e) => e.path === 'large.jpg')!.data)).toMatchObject({
      width: 3840,
      height: 2560,
    });
    expect(await decodeImage(page, entries.find((e) => e.path === 'transparent.png')!.data)).toMatchObject({
      width: 400,
      height: 300,
    });

    await page.getByTestId('recompress').click();
    await page.getByTestId('preset-max').click();
    await compressAll(page);
    ({ entries } = await downloadZipEntries(page));
    const large = entries.find((e) => e.path === 'large.jpg')!;
    expect(await decodeImage(page, large.data)).toMatchObject({ width: 1920, height: 1280 });
    expect(large.data.length).toBeLessThan(statSync(imageFixture('large.jpg')).size / 10);

    await page.getByTestId('recompress').click();
    await page.getByLabel('Preserve original dimensions').check();
    await compressAll(page);
    ({ entries } = await downloadZipEntries(page));
    expect(await decodeImage(page, entries.find((e) => e.path === 'large.jpg')!.data)).toMatchObject({
      width: 6000,
      height: 4000,
    });
  });

  test('applies EXIF orientation and can keep metadata for JPEG output', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'rotated.jpg');
    await page.getByLabel('Remove EXIF metadata').uncheck();
    await compressAll(page);
    const { entries } = await downloadZipEntries(page);
    const out = entries[0]!.data;
    // Stored 400×200 with orientation 6 → upright 200×400.
    expect(await decodeImage(page, out)).toMatchObject({ width: 200, height: 400 });
    expect(hasExif(out)).toBe(true);
    expect(Buffer.from(out).includes(Buffer.from('TestCam'))).toBe(true);
  });

  test('keeps the original when re-encoding would make it bigger', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'already-small.jpg');
    await page.getByTestId('preset-high').click();
    await compressAll(page);
    await expect(row(page, 'already-small.jpg')).toHaveAttribute('data-status', 'kept');
    await expect(row(page, 'already-small.jpg')).toContainText('original was kept');
    const { entries } = await downloadZipEntries(page);
    expect(entries[0]!.data.length).toBeLessThanOrEqual(statSync(imageFixture('already-small.jpg')).size);
  });

  test('isolates errors: broken files fail, the rest of the batch completes', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'corrupt.jpg', 'fake.png', 'dup-a/photo.jpg');
    await compressAll(page);
    await expect(page.getByTestId('stat-failed')).toHaveText('2');
    await expect(row(page, 'corrupt.jpg')).toHaveAttribute('data-status', 'error');
    await expect(row(page, 'corrupt.jpg')).toContainText(/could not be decoded|damaged/);
    await expect(row(page, 'fake.png')).toContainText('content does not match');
    await expect(row(page, 'photo.jpg')).toHaveAttribute('data-status', 'done');
    const { entries } = await downloadZipEntries(page);
    expect(entries.map((e) => e.path)).toEqual(['photo.jpg']);
  });

  test('pauses, resumes and cancels a large batch; cancelled images can be restarted', async ({ page }) => {
    await openImageTools(page);
    await addFolder(page, 'many');
    await expect(page.getByTestId('stat-total')).toHaveText('120');

    await page.getByTestId('start-batch').click();
    await page.getByTestId('pause-batch').click();
    await expect(page.getByTestId('batch-status')).toHaveText('Paused');
    const processed = Number(await page.getByTestId('stat-processed').textContent());
    expect(processed).toBeLessThan(120);
    await page.waitForTimeout(600);
    await expect(page.getByTestId('stat-processed')).toHaveText(String(processed)); // nothing runs while paused

    await page.getByTestId('resume-batch').click();
    await expect.poll(async () => Number(await page.getByTestId('stat-processed').textContent())).toBeGreaterThan(processed);
    await page.getByTestId('cancel-batch').click();
    await expect(page.getByTestId('batch-status')).toHaveAttribute('data-phase', 'idle');
    await expect(page.getByTestId('batch-status')).toContainText('Cancelled');
    await expect(page.getByTestId('stat-remaining')).toHaveText('0');
    const done = Number(await page.getByTestId('stat-processed').textContent());
    expect(done).toBeLessThan(120); // the rest were cancelled
    await page.getByTestId('image-list').evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(page.locator('[data-testid=image-row][data-status=cancelled]').first()).toBeVisible();

    // Finished results are kept; "Compress" picks up the cancelled ones.
    await expect(page.getByTestId('start-batch')).toContainText(`Compress ${120 - done} images`);
    await compressAll(page);
    await expect(page.getByTestId('stat-processed')).toHaveText('120');
    const { entries } = await downloadZipEntries(page);
    expect(entries).toHaveLength(120);
    expect(new Set(entries.map((e) => e.path)).size).toBe(120);
    expect(entries.every((e) => /^many\/set-[0-2]\/img-\d{3}\.jpg$/.test(e.path))).toBe(true);
  });

  test('memory stays bounded across a large batch', async ({ page }) => {
    await openImageTools(page);
    const heap = () =>
      page.evaluate(() => (performance as Performance & { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize);
    const before = await heap();
    await addFolder(page, 'many');
    await addImages(page, 'large.jpg');
    await compressAll(page, 120_000);
    await expect(page.getByTestId('stat-processed')).toHaveText('121');
    // Results are Blobs (held by the browser, outside the JS heap): the heap barely grows.
    expect((await heap()) - before).toBeLessThan(60 * 1024 * 1024);
    // The list is virtualized: only visible rows are in the DOM.
    expect(await rows(page).count()).toBeLessThan(60);
    // Workers are released when the batch ends.
    const { entries, bytes } = await downloadZipEntries(page);
    expect(entries).toHaveLength(121);
    expect(bytes.length).toBeGreaterThan(0);
  });

  test('saves to a new sub-folder without touching existing files', async ({ page }) => {
    await openImageTools(page);
    // Headless browsers can't show the folder picker: hand the app a real
    // directory handle from the origin-private file system instead.
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys())
        await root.removeEntry(name, { recursive: true });
      const existing = await root.getDirectoryHandle('compressed-images', { create: true });
      const w = await (await existing.getFileHandle('keep-me.txt', { create: true })).createWritable();
      await w.write('original');
      await w.close();
      (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker = async () =>
        root;
    });
    await addFolder(page, 'album');
    await compressAll(page);
    await page.getByTestId('save-folder').click();
    await expect(page.getByText('Saved 5 images')).toBeVisible();

    const tree = await page.evaluate(async () => {
      const out: string[] = [];
      const walk = async (dir: FileSystemDirectoryHandle, prefix: string) => {
        for await (const [name, handle] of (
          dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }
        ).entries()) {
          if (handle.kind === 'directory') await walk(handle as FileSystemDirectoryHandle, `${prefix}${name}/`);
          else out.push(`${prefix}${name}`);
        }
      };
      await walk(await navigator.storage.getDirectory(), '');
      return out.sort();
    });
    expect(tree).toEqual([
      'compressed-images (2)/album/2024/gradient.webp',
      'compressed-images (2)/album/2024/logo.png',
      'compressed-images (2)/album/2024/summer/mountain.jpeg',
      'compressed-images (2)/album/2024/sunset.webp',
      'compressed-images (2)/album/beach.jpg',
      'compressed-images/keep-me.txt',
    ]);
  });

  test('individual download of one result', async ({ page }) => {
    await openImageTools(page);
    await addImages(page, 'album/beach.jpg');
    await compressAll(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download beach.jpg' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('beach.jpg');
    expect(statSync(await download.path()).size).toBeLessThan(statSync(imageFixture('album/beach.jpg')).size);
  });

  test('is usable on a phone-sized screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openImageTools(page);
    await addImages(page, 'album/beach.jpg');
    await compressAll(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByTestId('download-zip')).toBeVisible();
  });
});

test('the PDF start screen links to Image Tools', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('open-image-tools').click();
  await expect(page).toHaveURL(/#\/images$/);
  await expect(page.getByTestId('image-tools')).toBeVisible();
  await expect(page.getByTestId('image-file-input')).toHaveAttribute('accept', /\.jpg.*\.png.*\.webp.*\.avif/);
});
