import { readFileSync } from 'node:fs';
import { expect, type Download, type Page } from '@playwright/test';
import { fixturePath } from '../fixtures';

export async function openFixture(page: Page, name: string, expectedPages?: number) {
  await page.getByTestId('file-input').setInputFiles(fixturePath(name));
  if (expectedPages !== undefined) {
    await expect(page.getByTestId('page-count')).toHaveText(`${expectedPages} page${expectedPages === 1 ? '' : 's'}`);
  }
}

export const thumbnails = (page: Page) => page.getByTestId('page-thumbnail');
export const thumbnail = (page: Page, n: number) => page.locator(`[data-testid=page-thumbnail][data-page-number="${n}"]`);

/** The thumbnail list is virtualized: scroll it so that page `n` is mounted and visible. */
export async function scrollToThumbnail(page: Page, n: number) {
  await page.getByTestId('thumbnail-list').evaluate(
    (el, top) => {
      el.scrollTop = top;
    },
    Math.max(0, (n - 1) * 224 - 120),
  );
  await thumbnail(page, n).scrollIntoViewIfNeeded();
}

export async function selectRange(page: Page, from: number, to: number) {
  await scrollToThumbnail(page, from);
  await thumbnail(page, from).getByRole('option').click();
  await scrollToThumbnail(page, to);
  await thumbnail(page, to)
    .getByRole('option')
    .click({ modifiers: ['Shift'] });
}

export async function downloadPdf(page: Page, fileName?: string): Promise<{ download: Download; bytes: Uint8Array }> {
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const dialog = page.getByRole('dialog');
  if (fileName) await dialog.getByLabel('File name').fill(fileName);
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('confirm-download').click()]);
  const path = await download.path();
  return { download, bytes: new Uint8Array(readFileSync(path)) };
}

/** Waits until the main page canvas has finished rendering and contains non-white pixels. */
export async function expectMainPageRendered(page: Page) {
  const main = page.getByTestId('main-page').locator('[data-render-state]');
  await expect(main).toHaveAttribute('data-render-state', 'done');
  const inked = await page
    .getByTestId('main-page')
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d');
      if (!ctx || canvas.width === 0) return 0;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 16) if (data[i]! < 200) ink++;
      return ink;
    });
  expect(inked).toBeGreaterThan(50);
}
