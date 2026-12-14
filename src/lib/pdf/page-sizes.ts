import type { Size } from '@/types/document';
import { toPoints } from '@/utils/units';

export type PagePresetId = 'A3' | 'A4' | 'A5' | 'Letter' | 'Legal';
export type PageSizeChoice = PagePresetId | 'custom';
export type Orientation = 'portrait' | 'landscape';

export interface PagePreset {
  id: PagePresetId;
  label: string;
  description: string;
  /** Portrait size in points. */
  size: Size;
}

export const PAGE_PRESETS: readonly PagePreset[] = [
  { id: 'A3', label: 'A3', description: '297 × 420 mm', size: { width: toPoints(297, 'mm'), height: toPoints(420, 'mm') } },
  { id: 'A4', label: 'A4', description: '210 × 297 mm', size: { width: toPoints(210, 'mm'), height: toPoints(297, 'mm') } },
  { id: 'A5', label: 'A5', description: '148 × 210 mm', size: { width: toPoints(148, 'mm'), height: toPoints(210, 'mm') } },
  { id: 'Letter', label: 'Letter', description: '8.5 × 11 in', size: { width: 612, height: 792 } },
  { id: 'Legal', label: 'Legal', description: '8.5 × 14 in', size: { width: 612, height: 1008 } },
];

export function getPreset(id: PagePresetId): PagePreset {
  const preset = PAGE_PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown page preset: ${id}`);
  return preset;
}

export function orient(size: Size, orientation: Orientation): Size {
  const short = Math.min(size.width, size.height);
  const long = Math.max(size.width, size.height);
  return orientation === 'portrait' ? { width: short, height: long } : { width: long, height: short };
}

export function orientationOf(size: Size): Orientation {
  return size.width > size.height ? 'landscape' : 'portrait';
}

/** Identify a preset matching the size (either orientation), within 1pt. */
export function matchPreset(size: Size): PagePresetId | null {
  for (const preset of PAGE_PRESETS) {
    const p = orient(preset.size, orientationOf(size));
    if (Math.abs(p.width - size.width) < 1 && Math.abs(p.height - size.height) < 1) return preset.id;
  }
  return null;
}

export function describePageSize(size: Size): string {
  const preset = matchPreset(size);
  if (!preset) return 'Custom';
  if (Math.abs(size.width - size.height) < 1) return preset;
  return `${preset} ${orientationOf(size) === 'landscape' ? 'Landscape' : 'Portrait'}`;
}
