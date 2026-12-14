// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PDFDocument } from 'pdf-lib';
import App from '@/App';
import { resetEditorStore, useEditorStore } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { useToastStore } from '@/store/toast-store';
import { readFixture } from '../fixtures';
import { downloads, installDomStubs } from './setup-dom';

vi.mock('@/lib/pdf/pdfjs', async () => (await import('./setup-dom')).fakePdfjs);
vi.mock('@/lib/pdf/pdf-renderer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pdf/pdf-renderer')>()),
  ...(await import('./setup-dom')).fakeRenderer,
}));

beforeAll(() => installDomStubs());
beforeEach(() => {
  resetEditorStore();
  useUiStore.setState({ inspectorTab: 'page', pendingDelete: null, exportDialogOpen: false, zoomMode: 'fit-page' });
  useToastStore.setState({ toasts: [] });
  downloads.length = 0;
});
afterEach(() => cleanup());

function pdfFile(name: string): File {
  return new File([readFixture(name) as BlobPart], name, { type: 'application/pdf' });
}

async function openPdf(user: ReturnType<typeof userEvent.setup>, name = 'multi-size.pdf') {
  render(<App />);
  await user.upload(screen.getByTestId('file-input'), pdfFile(name));
  await waitFor(() => expect(screen.getAllByTestId('page-thumbnail').length).toBeGreaterThan(0));
}

const thumbs = () => screen.getAllByTestId('page-thumbnail');
const thumb = (n: number) => thumbs()[n - 1]!;
const pageCount = () => screen.getByTestId('page-count').textContent;
const kinds = () => thumbs().map((t) => t.dataset.pageKind);
const option = (n: number) => within(thumb(n)).getByRole('option');

async function downloadAndLoad(user: ReturnType<typeof userEvent.setup>, fileName?: string) {
  await user.click(screen.getByRole('button', { name: /download pdf/i }));
  const dialog = await screen.findByRole('dialog');
  if (fileName) {
    const input = within(dialog).getByLabelText('File name');
    await user.clear(input);
    await user.type(input, fileName);
  }
  await user.click(within(dialog).getByTestId('confirm-download'));
  await waitFor(() => expect(downloads).toHaveLength(1));
  const bytes = new Uint8Array(await downloads[0]!.blob.arrayBuffer());
  return { name: downloads[0]!.name, doc: await PDFDocument.load(bytes) };
}

describe('opening documents', () => {
  it('loads a PDF and renders one thumbnail per page', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    expect(thumbs()).toHaveLength(6);
    expect(pageCount()).toBe('6 pages');
    expect(screen.getByTestId('document-name')).toHaveTextContent('multi-size.pdf');
    expect(thumbs().map((t) => t.dataset.pageNumber)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('of 6');
    expect(screen.getByTestId('info-size-name')).toHaveTextContent('A4 Portrait');
  });

  it('reports password-protected PDFs', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.upload(screen.getByTestId('file-input'), pdfFile('encrypted.pdf'));
    expect(await screen.findByTestId('load-error')).toHaveTextContent(/password-protected/i);
    expect(screen.queryAllByTestId('page-thumbnail')).toHaveLength(0);
  });

  it('reports corrupted PDFs and non-PDF files', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.upload(screen.getByTestId('file-input'), pdfFile('corrupted.pdf'));
    expect(await screen.findByTestId('load-error')).toHaveTextContent(/damaged/i);
    await user.upload(screen.getByTestId('file-input'), pdfFile('not-a-pdf.pdf'));
    await waitFor(() => expect(screen.getByTestId('load-error')).toHaveTextContent(/not a PDF/i));
  });
});

describe('selection and deletion', () => {
  it('selects pages with click, ctrl-click, shift-click, select all and deselect', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    await user.click(option(2));
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');
    await user.keyboard('{Control>}');
    await user.click(option(4));
    await user.keyboard('{/Control}');
    expect(screen.getByTestId('selection-count')).toHaveTextContent('2 selected');
    await user.keyboard('{Shift>}');
    await user.click(option(6));
    await user.keyboard('{/Shift}');
    expect(thumbs().filter((t) => t.dataset.selected === 'true').map((t) => t.dataset.pageNumber)).toEqual(['4', '5', '6']);
    await user.click(screen.getByRole('button', { name: /select all/i }));
    expect(screen.getByTestId('selection-count')).toHaveTextContent('6 selected');
    await user.click(screen.getByRole('button', { name: /deselect/i }));
    expect(screen.getByTestId('selection-count')).toHaveTextContent('None selected');
  });

  it('deletes a single page immediately and renumbers', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    await user.click(screen.getByRole('button', { name: 'Delete page 2' }));
    expect(thumbs()).toHaveLength(5);
    expect(pageCount()).toBe('5 pages');
    expect(thumbs().map((t) => t.dataset.pageNumber)).toEqual(['1', '2', '3', '4', '5']);
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('of 5');
  });

  it('asks for confirmation before deleting multiple pages', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    await user.click(option(1));
    await user.keyboard('{Shift>}');
    await user.click(option(3));
    await user.keyboard('{/Shift}');
    await user.click(screen.getByRole('button', { name: /delete 3 selected/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Delete 3 pages?');
    expect(dialog).toHaveTextContent('Pages 1–3 will be removed. 3 pages will remain.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(thumbs()).toHaveLength(6);

    await user.click(screen.getByRole('button', { name: /delete 3 selected/i }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /delete pages/i }));
    expect(thumbs()).toHaveLength(3);

    const { doc } = await downloadAndLoad(user);
    expect(doc.getPageCount()).toBe(3);
    // Remaining pages are originals 4, 5, 6 (A5, Legal, Custom).
    expect(doc.getPages().map((p) => Math.round(p.getHeight()))).toEqual([595, 1008, 300]);
  });

  it('refuses to delete every page', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    await user.click(screen.getByRole('button', { name: /select all/i }));
    await user.click(screen.getByRole('button', { name: /delete 6 selected/i }));
    expect(await screen.findByText('Cannot delete every page')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(thumbs()).toHaveLength(6);
  });
});

describe('adding pages', () => {
  it('inserts multiple blank pages at a chosen position with a chosen size', async () => {
    const user = userEvent.setup();
    await openPdf(user, 'three-pages.pdf');
    await user.click(screen.getByRole('tab', { name: /add pages/i }));
    const panel = screen.getByTestId('add-pages-panel');
    await user.selectOptions(within(panel).getByLabelText('Insert position'), 'start');
    const count = within(panel).getByLabelText('Number of pages');
    await user.clear(count);
    await user.type(count, '2');
    await user.selectOptions(within(panel).getByLabelText('Page size'), 'Letter');
    await user.click(within(panel).getByRole('radio', { name: /landscape/i }));
    expect(within(panel).getByTestId('add-summary')).toHaveTextContent('Inserts 2 blank Letter Landscape pages at the beginning.');
    await user.click(within(panel).getByTestId('apply-add'));
    expect(kinds()).toEqual(['blank', 'blank', 'source', 'source', 'source']);

    // Insert after page 3 via the custom position.
    await user.selectOptions(within(panel).getByLabelText('Insert position'), 'after-page');
    const after = within(panel).getByLabelText('After page number');
    await user.clear(after);
    await user.type(after, '3');
    await user.clear(count);
    await user.type(count, '1');
    await user.selectOptions(within(panel).getByLabelText('Page size'), 'custom');
    await user.clear(within(panel).getByLabelText('Width'));
    await user.type(within(panel).getByLabelText('Width'), '100');
    await user.clear(within(panel).getByLabelText('Height'));
    await user.type(within(panel).getByLabelText('Height'), '150');
    await user.click(within(panel).getByTestId('apply-add'));
    expect(kinds()).toEqual(['blank', 'blank', 'source', 'blank', 'source', 'source']);

    const { doc } = await downloadAndLoad(user);
    const sizes = doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
    expect(sizes).toEqual([[792, 612], [792, 612], [595, 842], [283, 425], [595, 842], [595, 842]]);
  });

  it('validates custom input', async () => {
    const user = userEvent.setup();
    await openPdf(user, 'three-pages.pdf');
    await user.click(screen.getByRole('tab', { name: /add pages/i }));
    const panel = screen.getByTestId('add-pages-panel');
    const count = within(panel).getByLabelText('Number of pages');
    await user.clear(count);
    await user.type(count, '0');
    expect(within(panel).getByTestId('apply-add')).toBeDisabled();
    expect(panel).toHaveTextContent(/whole number from 1/);
  });
});

describe('resizing pages', () => {
  it('resizes selected pages with a preview, and all pages, then exports the new sizes', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    await user.click(option(5));
    await user.click(screen.getByRole('tab', { name: /resize/i }));
    const panel = screen.getByTestId('resize-panel');
    expect(within(panel).getByTestId('resize-preview')).toHaveTextContent('Preview · page 5');
    await user.selectOptions(within(panel).getByLabelText('Page size'), 'Letter');
    await user.click(within(panel).getByTestId('apply-resize'));
    expect(thumb(5)).toHaveTextContent('Resized');
    expect(screen.getByTestId('main-page-size')).toHaveTextContent('Letter Portrait');

    // Keep-scale mode warns about clipping when shrinking.
    await user.click(within(panel).getByRole('radio', { name: /all pages/i }));
    await user.selectOptions(within(panel).getByLabelText('Page size'), 'A5');
    await user.click(within(panel).getByRole('radio', { name: /keep scale/i }));
    expect(within(panel).getByRole('alert')).toHaveTextContent(/will be clipped/);
    await user.click(within(panel).getByRole('radio', { name: /scale to fit/i }));
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(within(panel).getByTestId('apply-resize'));

    const { doc } = await downloadAndLoad(user);
    for (const page of doc.getPages()) {
      expect(page.getWidth()).toBeCloseTo(419.53, 1);
      expect(page.getHeight()).toBeCloseTo(595.28, 1);
    }
  });
});

describe('undo and redo', () => {
  it('undoes and redoes delete, add and resize, updating thumbnails', async () => {
    const user = userEvent.setup();
    await openPdf(user, 'three-pages.pdf');
    const undo = () => user.click(screen.getByRole('button', { name: 'Undo' }));
    const redo = () => user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Delete page 1' }));
    await user.click(screen.getByRole('button', { name: 'Insert blank page after page 2' }));
    expect(kinds()).toEqual(['source', 'source', 'blank']);
    await user.click(option(1));
    await user.click(screen.getByRole('tab', { name: /resize/i }));
    await user.click(screen.getByTestId('apply-resize'));
    expect(thumb(1)).toHaveTextContent('Resized');

    await undo();
    expect(thumb(1)).not.toHaveTextContent('Resized');
    await undo();
    expect(kinds()).toEqual(['source', 'source']);
    await undo();
    expect(thumbs()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();

    await redo();
    await redo();
    await redo();
    expect(kinds()).toEqual(['source', 'source', 'blank']);
    expect(thumb(1)).toHaveTextContent('Resized');

    // Keyboard shortcuts
    await user.keyboard('{Control>}z{/Control}');
    expect(thumb(1)).not.toHaveTextContent('Resized');
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(thumb(1)).toHaveTextContent('Resized');
  });
});

describe('export', () => {
  it('lets the user choose the file name and produces a valid PDF', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    const { name, doc } = await downloadAndLoad(user, 'My report');
    expect(name).toBe('My report.pdf');
    expect(doc.getPageCount()).toBe(6);
    expect(useEditorStore.getState().savedRevision).toBe(useEditorStore.getState().revision);
  });

  it('surfaces export failures instead of pretending success', async () => {
    const user = userEvent.setup();
    await openPdf(user);
    // Simulate a corrupted in-memory source.
    act(() => useEditorStore.setState({ sourceBytes: new Uint8Array([1, 2, 3]) }));
    await user.click(screen.getByRole('button', { name: /download pdf/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByTestId('confirm-download'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/not a PDF/i);
    expect(downloads).toHaveLength(0);
  });
});
