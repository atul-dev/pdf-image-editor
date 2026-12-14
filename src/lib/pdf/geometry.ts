import type { Box, FitMode, PageDescriptor, Rotation, Size, SourceDocumentInfo, SourcePageInfo } from '@/types/document';

/**
 * Placement of original content on a resized page, in *visual* space
 * (the page as displayed, rotation already applied). Since content is always
 * centered, the same offsets hold whether measured from the top-left or the
 * bottom-left corner.
 */
export interface Placement {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function computePlacement(source: Size, target: Size, fit: FitMode, margin = 0): Placement {
  let scale = 1;
  if (fit === 'fit') {
    const m = clampMargin(margin, target);
    const availW = target.width - 2 * m;
    const availH = target.height - 2 * m;
    scale = Math.min(availW / source.width, availH / source.height);
  }
  return {
    scale,
    offsetX: (target.width - source.width * scale) / 2,
    offsetY: (target.height - source.height * scale) / 2,
  };
}

/** Margins can never consume more than 45% of the page on either axis. */
export function clampMargin(margin: number, target: Size): number {
  if (!Number.isFinite(margin) || margin <= 0) return 0;
  return Math.min(margin, target.width * 0.45, target.height * 0.45);
}

/** True when content of `source` placed on `target` would be clipped. */
export function wouldClip(source: Size, target: Size, fit: FitMode): boolean {
  if (fit === 'fit') return false;
  return source.width > target.width + 0.01 || source.height > target.height + 0.01;
}

export function normalizeRotation(value: number): Rotation {
  const r = (((Math.round(value / 90) * 90) % 360) + 360) % 360;
  return r as Rotation;
}

export function visualSize(box: Box, rotation: Rotation): Size {
  return rotation % 180 === 0 ? { width: box.width, height: box.height } : { width: box.height, height: box.width };
}

/** Normalize a PDF rectangle array [x1 y1 x2 y2] (corners may be in any order). */
export function rectToBox(rect: readonly number[]): Box | null {
  if (rect.length < 4 || rect.some((n) => !Number.isFinite(n))) return null;
  const [a, b, c, d] = rect as [number, number, number, number];
  const x = Math.min(a, c);
  const y = Math.min(b, d);
  return { x, y, width: Math.abs(c - a), height: Math.abs(d - b) };
}

export function intersectBoxes(a: Box, b: Box): Box | null {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 - x1 <= 0 || y2 - y1 <= 0) return null;
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function getSourcePage(info: SourceDocumentInfo | null, index: number): SourcePageInfo {
  const page = info?.pages[index];
  if (!page) throw new Error(`Source page ${index + 1} does not exist`);
  return page;
}

/** Visual size of a descriptor as it will appear in the exported document. */
export function getPageSize(page: PageDescriptor, info: SourceDocumentInfo | null): Size {
  if (page.kind === 'blank') return { width: page.width, height: page.height };
  if (page.resize) return { width: page.resize.width, height: page.resize.height };
  const src = getSourcePage(info, page.sourceIndex);
  return { width: src.width, height: src.height };
}
