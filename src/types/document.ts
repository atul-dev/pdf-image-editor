/**
 * Document model.
 *
 * The editable document is an ordered list of lightweight *page descriptors*
 * that reference pages of the (immutable) original file. The original bytes
 * are kept once, in memory, and are never modified. Every edit produces a new
 * descriptor array (structural sharing), which makes undo/redo cheap: history
 * snapshots never duplicate PDF buffers.
 */

/** All dimensions are PDF points (1/72 inch). */
export interface Size {
  width: number;
  height: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Rotation = 0 | 90 | 180 | 270;

/**
 * How content is placed on a resized page.
 * - `fit`: scale proportionally so the whole page fits inside the new
 *   boundaries (minus margin) and center it. Never clips.
 * - `none`: keep the original scale and center it. Content may be clipped if
 *   the new page is smaller.
 */
export type FitMode = 'fit' | 'none';

export interface ResizeSpec {
  /** Target visual width in points (as seen when the page is displayed). */
  width: number;
  /** Target visual height in points. */
  height: number;
  fit: FitMode;
  /** Margin (points) kept around the content in `fit` mode. */
  margin: number;
}

/** Geometry of a page of the original file, read once at load time. */
export interface SourcePageInfo {
  /** Zero-based index in the original document. */
  index: number;
  /** Visible region (CropBox ∩ MediaBox) in unrotated user space. */
  box: Box;
  /** Page /Rotate value, normalized. */
  rotation: Rotation;
  /** Visual width (rotation applied). */
  width: number;
  /** Visual height (rotation applied). */
  height: number;
}

export interface SourceDocumentInfo {
  pageCount: number;
  pages: SourcePageInfo[];
  title?: string;
}

export interface SourcePageDescriptor {
  id: string;
  kind: 'source';
  sourceIndex: number;
  /** null = original size. A resize is always relative to the original page. */
  resize: ResizeSpec | null;
}

export interface BlankPageDescriptor {
  id: string;
  kind: 'blank';
  width: number;
  height: number;
}

export type PageDescriptor = SourcePageDescriptor | BlankPageDescriptor;

export type InsertPosition =
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'after'; index: number }
  | { type: 'before'; index: number };
