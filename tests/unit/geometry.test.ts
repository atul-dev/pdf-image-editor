import { describe, expect, it } from 'vitest';
import { clampMargin, computePlacement, intersectBoxes, normalizeRotation, rectToBox, visualSize, wouldClip } from '@/lib/pdf/geometry';
import { describePageSize, matchPreset, orient } from '@/lib/pdf/page-sizes';
import { fromPoints, toPoints } from '@/utils/units';

describe('computePlacement', () => {
  it('scales proportionally and centers when fitting a larger page into a smaller one', () => {
    const p = computePlacement({ width: 612, height: 1008 }, { width: 612, height: 792 }, 'fit');
    expect(p.scale).toBeCloseTo(792 / 1008);
    expect(p.offsetY).toBeCloseTo(0);
    expect(p.offsetX).toBeCloseTo((612 - 612 * (792 / 1008)) / 2);
  });

  it('scales up a small page to fit a large one', () => {
    const p = computePlacement({ width: 100, height: 100 }, { width: 400, height: 200 }, 'fit');
    expect(p.scale).toBe(2);
    expect(p.offsetX).toBe(100);
    expect(p.offsetY).toBe(0);
  });

  it('respects margins in fit mode', () => {
    const p = computePlacement({ width: 100, height: 100 }, { width: 220, height: 220 }, 'fit', 10);
    expect(p.scale).toBe(2);
    expect(p.offsetX).toBe(10);
  });

  it('keeps scale 1 in "none" mode and centers (possibly negative offsets = clipping)', () => {
    const p = computePlacement({ width: 600, height: 800 }, { width: 400, height: 400 }, 'none', 50);
    expect(p).toEqual({ scale: 1, offsetX: -100, offsetY: -200 });
    expect(wouldClip({ width: 600, height: 800 }, { width: 400, height: 400 }, 'none')).toBe(true);
    expect(wouldClip({ width: 600, height: 800 }, { width: 400, height: 400 }, 'fit')).toBe(false);
  });

  it('never lets margins consume the page', () => {
    expect(clampMargin(1000, { width: 100, height: 200 })).toBe(45);
    expect(clampMargin(-5, { width: 100, height: 200 })).toBe(0);
  });
});

describe('box helpers', () => {
  it('normalizes rectangles with reversed corners', () => {
    expect(rectToBox([200, 300, 0, 0])).toEqual({ x: 0, y: 0, width: 200, height: 300 });
    expect(rectToBox([0, 0, Number.NaN, 1])).toBeNull();
  });
  it('intersects boxes', () => {
    expect(intersectBoxes({ x: 0, y: 0, width: 100, height: 100 }, { x: 50, y: 50, width: 100, height: 100 })).toEqual({
      x: 50,
      y: 50,
      width: 50,
      height: 50,
    });
    expect(intersectBoxes({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 20, width: 5, height: 5 })).toBeNull();
  });
  it('handles rotations', () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
    expect(visualSize({ x: 0, y: 0, width: 100, height: 200 }, 90)).toEqual({ width: 200, height: 100 });
  });
});

describe('page sizes and units', () => {
  it('converts units', () => {
    expect(toPoints(25.4, 'mm')).toBeCloseTo(72);
    expect(toPoints(1, 'in')).toBe(72);
    expect(fromPoints(72, 'mm')).toBeCloseTo(25.4);
  });
  it('matches presets in both orientations', () => {
    expect(matchPreset({ width: 595.28, height: 841.89 })).toBe('A4');
    expect(matchPreset({ width: 841.89, height: 595.28 })).toBe('A4');
    expect(matchPreset({ width: 612, height: 1008 })).toBe('Legal');
    expect(matchPreset({ width: 400, height: 300 })).toBeNull();
    expect(describePageSize({ width: 792, height: 612 })).toBe('Letter Landscape');
  });
  it('orients sizes', () => {
    expect(orient({ width: 100, height: 200 }, 'landscape')).toEqual({ width: 200, height: 100 });
    expect(orient({ width: 200, height: 100 }, 'portrait')).toEqual({ width: 100, height: 200 });
  });
});
