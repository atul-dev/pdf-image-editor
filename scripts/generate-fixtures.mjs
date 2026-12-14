// Generates the PDF fixtures used by unit, integration and end-to-end tests.
// Every page carries its label ("Page N") so tests can verify page order after
// edits, plus a "CENTER" marker for checking content placement after resizing.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, PDFString, StandardFonts, degrees, rgb } from 'pdf-lib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'generated');
const mm = (v) => (v * 72) / 25.4;

export const SIZES = {
  A4: [mm(210), mm(297)],
  Letter: [612, 792],
  A4L: [mm(297), mm(210)],
  A5: [mm(148), mm(210)],
  Legal: [612, 1008],
  Custom: [400, 300],
};

async function labelledPage(doc, font, size, label, color = rgb(0.2, 0.3, 0.8)) {
  const [w, h] = size;
  const page = doc.addPage([w, h]);
  page.drawRectangle({ x: 10, y: 10, width: w - 20, height: h - 20, borderColor: color, borderWidth: 4 });
  page.drawText(label, { x: 40, y: h - 70, size: 32, font, color: rgb(0, 0, 0) });
  const cw = font.widthOfTextAtSize('CENTER', 20);
  page.drawText('CENTER', { x: w / 2 - cw / 2, y: h / 2 - 7, size: 20, font, color: rgb(0.8, 0.1, 0.1) });
  return page;
}

async function multiSize() {
  const doc = await PDFDocument.create();
  doc.setTitle('Multi-size fixture');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let n = 1;
  for (const size of Object.values(SIZES)) await labelledPage(doc, font, size, `Page ${n++}`);
  return doc.save();
}

async function simple(pages, size = SIZES.A4) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) await labelledPage(doc, font, size, `Page ${i}`);
  return doc.save();
}

/** Page 1: /Rotate 90. Page 2: CropBox smaller than and offset within MediaBox. Page 3: inherited MediaBox only. */
async function rotatedAndCropped() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = await labelledPage(doc, font, SIZES.A4, 'Page 1');
  p1.setRotation(degrees(90));
  const p2 = await labelledPage(doc, font, [600, 800], 'Page 2');
  // Content outside the crop box (must stay hidden after resizing):
  p2.drawText('HIDDEN', { x: 5, y: 400, size: 30, font });
  p2.setCropBox(100, 100, 400, 600);
  await labelledPage(doc, font, SIZES.Letter, 'Page 3');
  return doc.save();
}

/** A page with a link annotation, to check annotations follow resized content. */
async function annotated() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = await labelledPage(doc, font, SIZES.Letter, 'Page 1');
  const link = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [100, 100, 300, 150],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://example.com/') },
    }),
  );
  page.node.set(PDFName.of('Annots'), doc.context.obj([link]));
  await labelledPage(doc, font, SIZES.Letter, 'Page 2');
  return doc.save();
}

async function encrypted() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  await labelledPage(doc, font, SIZES.A4, 'Secret');
  doc.context.trailerInfo.Encrypt = doc.context.register(
    doc.context.obj({ Filter: 'Standard', V: 1, R: 2, Length: 40, P: -44, O: PDFString.of('x'.repeat(32)), U: PDFString.of('y'.repeat(32)) }),
  );
  return doc.save({ useObjectStreams: false });
}

export async function generateFixtures() {
  mkdirSync(OUT, { recursive: true });
  const files = {
    'multi-size.pdf': await multiSize(),
    'three-pages.pdf': await simple(3),
    'single-page.pdf': await simple(1, SIZES.Letter),
    'rotated-cropped.pdf': await rotatedAndCropped(),
    'annotated.pdf': await annotated(),
    'large-300-pages.pdf': await simple(300, SIZES.Letter),
    'encrypted.pdf': await encrypted(),
    'corrupted.pdf': new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R\nthis is not a valid pdf ' + 'x'.repeat(500)),
    'not-a-pdf.pdf': new TextEncoder().encode('Hello, I am a plain text file pretending to be a PDF.'),
  };
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(OUT, name), bytes);
  return OUT;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  generateFixtures().then((dir) => console.log(`[fixtures] written to ${dir}`));
}
