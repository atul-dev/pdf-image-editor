import { describe, expect, it } from 'vitest';
import { analyzePdf, hasPdfSignature } from '@/lib/pdf/pdf-analyzer';
import { PdfError } from '@/lib/pdf/errors';
import { FIXTURE_SIZES, readFixture } from '../fixtures';

async function expectCode(bytes: Uint8Array, code: string) {
  const error = await analyzePdf(bytes).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(PdfError);
  expect((error as PdfError).code).toBe(code);
}

describe('analyzePdf', () => {
  it('reads page count, sizes and title', async () => {
    const info = await analyzePdf(readFixture('multi-size.pdf'));
    expect(info.pageCount).toBe(6);
    expect(info.title).toBe('Multi-size fixture');
    const expected = Object.values(FIXTURE_SIZES);
    info.pages.forEach((p, i) => {
      expect(p.width).toBeCloseTo(expected[i]!.width, 2);
      expect(p.height).toBeCloseTo(expected[i]!.height, 2);
    });
  });

  it('applies /Rotate and the CropBox', async () => {
    const info = await analyzePdf(readFixture('rotated-cropped.pdf'));
    expect(info.pages[0]).toMatchObject({ rotation: 90 });
    expect(info.pages[0]!.width).toBeCloseTo(FIXTURE_SIZES.A4.height, 2);
    expect(info.pages[1]).toMatchObject({ box: { x: 100, y: 100, width: 400, height: 600 }, width: 400, height: 600 });
  });

  it('rejects encrypted, corrupted, empty and non-PDF files with specific errors', async () => {
    await expectCode(readFixture('encrypted.pdf'), 'encrypted');
    await expectCode(readFixture('corrupted.pdf'), 'corrupted');
    await expectCode(readFixture('not-a-pdf.pdf'), 'not-pdf');
    await expectCode(new Uint8Array(), 'empty-file');
  });

  it('detects the PDF signature', () => {
    expect(hasPdfSignature(new TextEncoder().encode('%PDF-1.4'))).toBe(true);
    expect(hasPdfSignature(new TextEncoder().encode('garbage\n%PDF-1.4'))).toBe(true);
    expect(hasPdfSignature(new TextEncoder().encode('hello'))).toBe(false);
  });
});
