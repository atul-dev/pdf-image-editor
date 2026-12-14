/** Low-level helpers for reading page structure with pdf-lib. */
import { PDFArray, PDFName, PDFNumber, type PDFObject, type PDFPage } from 'pdf-lib';
import type { Box, Rotation } from '@/types/document';
import { intersectBoxes, normalizeRotation, rectToBox } from './geometry';

/** US Letter: the default PDF readers use when a page has no valid MediaBox. */
const DEFAULT_MEDIA_BOX: Box = { x: 0, y: 0, width: 612, height: 792 };

function readNumberArray(page: PDFPage, value: PDFObject | undefined): number[] | null {
  if (!value) return null;
  const arr = page.doc.context.lookup(value);
  if (!(arr instanceof PDFArray)) return null;
  return arr.asArray().map((item) => {
    const n = page.doc.context.lookup(item);
    return n instanceof PDFNumber ? n.asNumber() : Number.NaN;
  });
}

function readBox(page: PDFPage, name: 'MediaBox' | 'CropBox'): Box | null {
  const raw = readNumberArray(page, page.node.getInheritableAttribute(PDFName.of(name)));
  const box = raw ? rectToBox(raw) : null;
  return box && box.width > 0 && box.height > 0 ? box : null;
}

/** The visible page region: CropBox clipped to MediaBox (as PDF readers do). */
export function readVisibleBox(page: PDFPage): Box {
  const media = readBox(page, 'MediaBox') ?? DEFAULT_MEDIA_BOX;
  const crop = readBox(page, 'CropBox');
  if (!crop) return media;
  return intersectBoxes(crop, media) ?? media;
}

export function readRotation(page: PDFPage): Rotation {
  const value = page.node.getInheritableAttribute(PDFName.of('Rotate'));
  const n = value ? page.doc.context.lookup(value) : undefined;
  return normalizeRotation(n instanceof PDFNumber ? n.asNumber() : 0);
}
