import { expect, test, type BrowserContext, type Request } from '@playwright/test';
import { inspectPdf } from '../helpers/pdf-inspect';
import { downloadPdf, expectMainPageRendered, openFixture, thumbnail } from './helpers';
import { addFolder, compressAll, downloadZipEntries } from './image-helpers';

async function waitForOfflineReady(page: import('@playwright/test').Page) {
  await expect(page.getByTestId('offline-readiness')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  // The page must be controlled by the service worker for offline reloads.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

function recordRequests(context: BrowserContext) {
  const requests: Request[] = [];
  context.on('request', (r) => requests.push(r));
  return requests;
}

test('works offline after the first visit: load, edit and export without a network', async ({ context, page }) => {
  await page.goto('/');
  await waitForOfflineReady(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('network-status')).toHaveAttribute('data-online', 'false');
  await expect(page.getByRole('heading', { name: /Open a PDF/ }).or(page.getByText('Open a PDF to start editing'))).toBeVisible();

  // PDF.js (worker, fonts, cmaps) and the pdf-lib worker must all come from the cache.
  await openFixture(page, 'multi-size.pdf', 6);
  await expectMainPageRendered(page);
  await expect(thumbnail(page, 2).locator('[data-render-state]')).toHaveAttribute('data-render-state', 'done');

  await thumbnail(page, 1).getByRole('option').click();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('page-count')).toHaveText('5 pages');
  await page.getByRole('tab', { name: 'Add pages' }).click();
  await page.getByTestId('add-pages-panel').getByLabel('Insert position').selectOption('end');
  await page.getByTestId('apply-add').click();
  await page.getByRole('tab', { name: 'Resize' }).click();
  await page
    .getByTestId('resize-panel')
    .getByRole('radio', { name: /All pages/ })
    .click();
  await page.getByTestId('apply-resize').click();

  const { bytes } = await downloadPdf(page, 'offline-export');
  const pages = await inspectPdf(bytes);
  expect(pages.map((p) => p.label)).toEqual(['Page 2', 'Page 3', 'Page 4', 'Page 5', 'Page 6', null]);
  for (const p of pages) {
    expect(p.width).toBeCloseTo(595.28, 1);
    expect(p.height).toBeCloseTo(841.89, 1);
  }
  await context.setOffline(false);
});

test('opening, editing and exporting a PDF sends no document data over the network', async ({ context, page, baseURL }) => {
  await page.goto('/');
  await waitForOfflineReady(page);
  const requests = recordRequests(context);

  await openFixture(page, 'multi-size.pdf', 6);
  await expectMainPageRendered(page);
  await thumbnail(page, 2).getByRole('option').click();
  await page.keyboard.press('Delete');
  await page.getByRole('tab', { name: 'Resize' }).click();
  await page.getByTestId('apply-resize').click();
  await downloadPdf(page);

  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    // Only blob:/data: URLs (local) or same-origin static asset GETs are allowed.
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, `unexpected request to ${r.url()}`).toBe(origin);
    expect(r.method(), `unexpected ${r.method()} ${r.url()}`).toBe('GET');
    expect(r.postData()).toBeNull();
    expect(url.search, `query string on ${r.url()}`).toBe('');
    expect(url.pathname).toMatch(
      /^\/(assets|pdfjs|icons)\/|^\/(index\.html|favicon\.svg|manifest\.webmanifest|sw\.js|workbox-[\w-]+\.js)?$/,
    );
  }
  // Nothing PDF-like was requested from or sent to any server.
  expect(requests.filter((r) => r.url().endsWith('.pdf'))).toHaveLength(0);
});

test('shows the offline readiness indicator while installing and when ready', async ({ page }) => {
  await page.goto('/');
  const indicator = page.getByTestId('offline-readiness');
  await expect(indicator).toHaveAttribute('data-state', /installing|ready/);
  await waitForOfflineReady(page);
  await expect(indicator).toHaveText('Offline ready');
});

test('Image Tools work fully offline and never send images over the network', async ({ context, page, baseURL }) => {
  await page.goto('/');
  await waitForOfflineReady(page);
  await context.setOffline(true);
  const requests = recordRequests(context);

  // Cold start offline, directly into the Image Tools section.
  await page.goto('/#/images');
  await expect(page.getByTestId('network-status')).toHaveAttribute('data-online', 'false');
  await expect(page.getByTestId('image-tools')).toBeVisible();
  await addFolder(page, 'album');
  await compressAll(page);
  await expect(page.getByTestId('stat-failed')).toHaveText('0');
  const { entries } = await downloadZipEntries(page);
  expect(entries).toHaveLength(5);

  // Switching back to the PDF editor still works offline.
  await page
    .getByRole('navigation', { name: 'Tools' })
    .getByRole('link', { name: /PDF Tools/ })
    .click();
  await openFixture(page, 'three-pages.pdf', 3);
  await expectMainPageRendered(page);

  // Every request was served by this origin's service worker cache; no image was requested or sent.
  const origin = new URL(baseURL!).origin;
  expect(
    requests.filter((r) => !r.url().startsWith(origin) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')),
  ).toHaveLength(0);
  expect(requests.filter((r) => r.method() !== 'GET')).toHaveLength(0);
  expect(requests.filter((r) => /\.(jpe?g|png|webp|avif)$/i.test(r.url()) && !r.url().includes('/icons/'))).toHaveLength(0);
  await context.setOffline(false);
});
