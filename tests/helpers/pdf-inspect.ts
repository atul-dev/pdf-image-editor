/**
 * Independent verification of generated PDFs:
 *  - PDF.js (legacy Node build) re-opens the file and extracts page sizes and text positions.
 *  - Poppler tools (pdfinfo / pdftoppm), when installed, provide a second, unrelated parser and renderer.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface InspectedText {
  str: string;
  /** Viewport coordinates (origin top-left, rotation applied), PDF points. */
  x: number;
  y: number;
}

export interface InspectedPage {
  width: number;
  height: number;
  rotation: number;
  texts: InspectedText[];
  label: string | null;
  annotations: { subtype: string; rect: number[] }[];
}

export async function inspectPdf(bytes: Uint8Array): Promise<InspectedPage[]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, isEvalSupported: false } as Parameters<
    typeof pdfjs.getDocument
  >[0]).promise;
  try {
    const pages: InspectedPage[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const texts: InspectedText[] = [];
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        texts.push({ str: item.str, x, y });
      }
      const annots = await page.getAnnotations();
      pages.push({
        width: viewport.width,
        height: viewport.height,
        rotation: page.rotate,
        texts,
        label: texts.find((t) => /^Page \d+$/.test(t.str))?.str ?? null,
        annotations: annots.map((a: { subtype: string; rect: number[] }) => ({ subtype: a.subtype, rect: a.rect })),
      });
      page.cleanup();
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

export function hasPoppler(): boolean {
  try {
    execFileSync('pdfinfo', ['-v'], { stdio: 'ignore' });
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function withTempFile<T>(bytes: Uint8Array, fn: (path: string, dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'pdf-test-'));
  const path = join(dir, 'doc.pdf');
  writeFileSync(path, bytes);
  try {
    return fn(path, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Page sizes as reported by poppler's pdfinfo (throws if poppler cannot parse the file). */
export function popplerPageSizes(bytes: Uint8Array): { width: number; height: number }[] {
  return withTempFile(bytes, (path) => {
    const out = execFileSync('pdfinfo', ['-f', '1', '-l', '100000', path], { encoding: 'utf8' });
    const sizes: { width: number; height: number; rot: number }[] = [];
    for (const line of out.split('\n')) {
      const m = /^Page\s+\d+ size:\s+([\d.]+) x ([\d.]+)/.exec(line);
      if (m) sizes.push({ width: Number(m[1]), height: Number(m[2]), rot: 0 });
      const r = /^Page\s+(\d+) rot:\s+(\d+)/.exec(line);
      if (r) sizes[Number(r[1]) - 1]!.rot = Number(r[2]);
    }
    // pdfinfo reports unrotated sizes; apply rotation to compare visual sizes.
    return sizes.map((s) => (s.rot % 180 === 0 ? { width: s.width, height: s.height } : { width: s.height, height: s.width }));
  });
}

/** Renders one page with poppler at 1 px per point and returns grayscale pixels. */
export function popplerRenderGray(bytes: Uint8Array, pageNumber: number): { width: number; height: number; pixels: Uint8Array } {
  return withTempFile(bytes, (path, dir) => {
    const prefix = join(dir, 'out');
    execFileSync('pdftoppm', [
      '-f',
      String(pageNumber),
      '-l',
      String(pageNumber),
      '-r',
      '72',
      '-gray',
      '-singlefile',
      path,
      prefix,
    ]);
    const data = readFileSync(`${prefix}.pgm`);
    // Parse binary PGM (P5): header "P5\n<w> <h>\n<max>\n"
    const header = data.subarray(0, 64).toString('latin1');
    const m = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(header);
    if (!m) throw new Error('Unexpected PGM output');
    const width = Number(m[1]);
    const height = Number(m[2]);
    return { width, height, pixels: new Uint8Array(data.subarray(m[0].length, m[0].length + width * height)) };
  });
}

/** Fraction of non-white pixels in a rectangle (top-left origin, pixels). */
export function inkRatio(img: { width: number; pixels: Uint8Array }, x: number, y: number, w: number, h: number): number {
  let ink = 0;
  let total = 0;
  for (let j = Math.max(0, Math.floor(y)); j < Math.floor(y + h); j++) {
    for (let i = Math.max(0, Math.floor(x)); i < Math.floor(x + w); i++) {
      total++;
      if ((img.pixels[j * img.width + i] ?? 255) < 200) ink++;
    }
  }
  return total ? ink / total : 0;
}
