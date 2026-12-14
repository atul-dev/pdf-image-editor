import { describe, expect, it } from 'vitest';
import { formatBytes, sanitizeFileName, suggestOutputName } from '@/lib/file/download';
import { parseFormSize, stateFromSize } from '@/features/page-size/page-size-form';

describe('file names', () => {
  it('sanitizes output names and enforces the .pdf extension', () => {
    expect(sanitizeFileName('report')).toBe('report.pdf');
    expect(sanitizeFileName('a/b\\c:d*?.pdf')).toBe('a_b_c_d__.pdf');
    expect(sanitizeFileName('   ')).toBe('document.pdf');
    expect(sanitizeFileName('..hidden')).toBe('hidden.pdf');
    expect(sanitizeFileName('x'.repeat(300)).length).toBeLessThanOrEqual(200);
    expect(suggestOutputName('Contract.PDF')).toBe('Contract-edited.pdf');
  });
  it('formats sizes', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('page size form', () => {
  it('round-trips presets and validates custom input', () => {
    const state = stateFromSize({ width: 612, height: 792 });
    expect(state.choice).toBe('Letter');
    expect(parseFormSize(state).size).toEqual({ width: 612, height: 792 });
    expect(parseFormSize({ ...state, choice: 'custom', width: '100', height: '50', unit: 'mm' }).size?.width).toBeCloseTo(283.46, 1);
    expect(parseFormSize({ ...state, choice: 'custom', width: 'abc', height: '50' }).error).toBeTruthy();
    expect(parseFormSize({ ...state, choice: 'custom', width: '0', height: '50' }).error).toBeTruthy();
  });
});
