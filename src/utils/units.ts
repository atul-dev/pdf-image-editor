import type { Size } from '@/types/document';

export type Unit = 'mm' | 'in' | 'pt';

export const POINTS_PER_INCH = 72;
export const MM_PER_INCH = 25.4;

export function toPoints(value: number, unit: Unit): number {
  switch (unit) {
    case 'pt':
      return value;
    case 'in':
      return value * POINTS_PER_INCH;
    case 'mm':
      return (value * POINTS_PER_INCH) / MM_PER_INCH;
  }
}

export function fromPoints(points: number, unit: Unit): number {
  switch (unit) {
    case 'pt':
      return points;
    case 'in':
      return points / POINTS_PER_INCH;
    case 'mm':
      return (points * MM_PER_INCH) / POINTS_PER_INCH;
  }
}

const DECIMALS: Record<Unit, number> = { mm: 1, in: 2, pt: 1 };

export function roundForUnit(value: number, unit: Unit): number {
  const f = 10 ** DECIMALS[unit];
  return Math.round(value * f) / f;
}

export function formatLength(points: number, unit: Unit): string {
  return `${roundForUnit(fromPoints(points, unit), unit)}`;
}

export function formatSize(size: Size, unit: Unit = 'mm'): string {
  return `${formatLength(size.width, unit)} × ${formatLength(size.height, unit)} ${unit}`;
}

/** Smallest / largest page edge accepted (PDF spec implementation limits: 3pt … 14400pt). */
export const MIN_PAGE_POINTS = 3;
export const MAX_PAGE_POINTS = 14400;

export function isValidPageLength(points: number): boolean {
  return Number.isFinite(points) && points >= MIN_PAGE_POINTS && points <= MAX_PAGE_POINTS;
}
