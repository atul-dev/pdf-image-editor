import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { inspectPdf, hasPoppler, popplerPageSizes } from '../helpers/pdf-inspect';
import { downloadPdf, expectMainPageRendered, openFixture, scrollToThumbnail, selectRange, thumbnail } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('complete editing workflow: delete, add, resize, undo/redo, download', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  await openFixture(page, 'multi-size.pdf', 6);
  await expect(page.getByTestId('document-name')).toHaveText('multi-size.pdf');
  await expectMainPageRendered(page);
  // Thumbnails render real pixels.
  await expect(thumbnail(page, 1).locator('[data-render-state]')).toHaveAttribute('data-render-state', 'done');

  // Delete pages 2–3 (with confirmation).
  await selectRange(page, 2, 3);
  await page.getByRole('button', { name: /Delete 2 selected/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete pages' }).click();
  await expect(page.getByTestId('page-count')).toHaveText('4 pages');

  // Add 2 blank A5 landscape pages at the beginning.
  await page.getByRole('tab', { name: 'Add pages' }).click();
  const add = page.getByTestId('add-pages-panel');
  await add.getByLabel('Insert position').selectOption('start');
  await add.getByLabel('Number of pages').fill('2');
  await add.getByLabel('Page size').selectOption('A5');
  await add.getByRole('radio', { name: 'Landscape' }).click();
  await add.getByTestId('apply-add').click();
  await expect(page.getByTestId('page-count')).toHaveText('6 pages');
  await expect(thumbnail(page, 1)).toHaveAttribute('data-page-kind', 'blank');

  // Resize original page 5 (Legal, now at position 5) to Letter.
  await thumbnail(page, 5).getByRole('option').click();
  await page.getByRole('tab', { name: 'Resize' }).click();
  const resize = page.getByTestId('resize-panel');
  await resize.getByLabel('Page size').selectOption('Letter');
  await expect(resize.getByTestId('resize-preview')).toContainText('Preview · page 5');
  await resize.getByTestId('apply-resize').click();
  await expect(thumbnail(page, 5)).toContainText('Resized');
  await expectMainPageRendered(page);

  // Undo the resize, redo it.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(thumbnail(page, 5)).not.toContainText('Resized');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(thumbnail(page, 5)).toContainText('Resized');

  const { download, bytes } = await downloadPdf(page, 'edited-output');
  expect(download.suggestedFilename()).toBe('edited-output.pdf');

  const pages = await inspectPdf(bytes);
  expect(pages.map((p) => p.label)).toEqual([null, null, 'Page 1', 'Page 4', 'Page 5', 'Page 6']);
  expect(Math.round(pages[0]!.width)).toBe(595);
  expect(Math.round(pages[0]!.height)).toBe(420);
  expect(pages[4]).toMatchObject({ width: 612, height: 792 });
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(6);
  if (hasPoppler()) expect(popplerPageSizes(bytes)).toHaveLength(6);
  expect(consoleErrors).toEqual([]);
});

test('navigation and zoom controls', async ({ page }) => {
  await openFixture(page, 'three-pages.pdf', 3);
  await expect(page.getByTestId('main-page')).toHaveAttribute('data-page-number', '1');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByTestId('main-page')).toHaveAttribute('data-page-number', '2');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('main-page')).toHaveAttribute('data-page-number', '3');
  await page.getByLabel('Current page').fill('1');
  await page.getByLabel('Current page').press('Enter');
  await expect(page.getByTestId('main-page')).toHaveAttribute('data-page-number', '1');

  const width = () => page.getByTestId('main-page').evaluate((el) => el.getBoundingClientRect().width);
  await page.getByRole('button', { name: 'Fit to page' }).click();
  const fitPage = await width();
  await page.getByRole('button', { name: 'Fit to width' }).click();
  await expect.poll(width).toBeGreaterThan(fitPage);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.getByLabel('Zoom level').selectOption('0.5');
  await expect.poll(width).toBeCloseTo((595.28 * 96) / 72 / 2, -1);
  await expectMainPageRendered(page);
});

test('refuses to delete every page', async ({ page }) => {
  await openFixture(page, 'three-pages.pdf', 3);
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.keyboard.press('Delete');
  await expect(page.getByText('Cannot delete every page')).toBeVisible();
  await expect(page.getByTestId('page-count')).toHaveText('3 pages');
});

test('handles password-protected and corrupted files with clear messages', async ({ page }) => {
  await openFixture(page, 'encrypted.pdf');
  await expect(page.getByTestId('load-error')).toContainText('password-protected');
  await openFixture(page, 'corrupted.pdf');
  await expect(page.getByTestId('load-error')).toContainText('damaged');
  await openFixture(page, 'not-a-pdf.pdf');
  await expect(page.getByTestId('load-error')).toContainText('not a PDF');
  // A valid file still opens afterwards.
  await openFixture(page, 'single-page.pdf', 1);
});

test('large documents load quickly and render thumbnails lazily', async ({ page }) => {
  const started = Date.now();
  await openFixture(page, 'large-300-pages.pdf', 300);
  await expectMainPageRendered(page);
  expect(Date.now() - started).toBeLessThan(15_000);
  await expect(thumbnail(page, 1).locator('[data-render-state]')).toHaveAttribute('data-render-state', 'done');
  // The thumbnail list is a bounded scroll container (not stretched by its virtual spacers)…
  const list = await page.getByTestId('thumbnail-list').evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight }));
  expect(list.client).toBeLessThan(page.viewportSize()!.height);
  expect(list.scroll).toBeGreaterThan(300 * 200);
  // …and virtualized: only a small window of the 300 thumbnails is mounted and rendered.
  expect(await page.getByTestId('page-thumbnail').count()).toBeLessThan(30);
  expect(await page.locator('[data-testid=page-thumbnail] [data-render-state=done]').count()).toBeLessThan(30);
  await scrollToThumbnail(page, 250);
  await expect(thumbnail(page, 250).locator('[data-render-state]')).toHaveAttribute('data-render-state', 'done');

  // Bulk edit: delete pages 101–300 and export.
  await selectRange(page, 101, 300);
  await page.getByRole('button', { name: /Delete 200 selected/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete pages' }).click();
  await expect(page.getByTestId('page-count')).toHaveText('100 pages');
  const { bytes } = await downloadPdf(page);
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(100);
});

test('production build enforces a strict Content-Security-Policy', async ({ page }) => {
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("default-src 'self'");
  const violations: string[] = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && violations.push(m.text()));
  await openFixture(page, 'rotated-cropped.pdf', 3);
  await expectMainPageRendered(page);
  expect(violations).toEqual([]);
});
