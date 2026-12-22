# Offline PDF & Image Editor

A privacy-first PDF editor and batch image compressor that runs entirely in your browser. Nothing is uploaded: there is no server, no account and no analytics. Once the app has been loaded once, both tools work **fully offline**.

- **PDF Tools:** open a PDF from your device, **delete pages**, **resize pages** (with proper content scaling), **insert blank pages**, undo/redo any change, and download the result.
- **Image Tools:** **compress, resize and convert hundreds or thousands of images** at once (JPEG, PNG, WebP, AVIF). You can drop whole folders, and the results download as a ZIP that keeps the folder structure, or save straight to a folder.

**Stack:** React 19 · TypeScript (strict) · Vite 8 · Tailwind CSS 4 + shadcn/ui-style components (Radix) · Lucide · Zustand · PDF.js 5 · pdf-lib · vite-plugin-pwa/Workbox · UPNG.js (PNG quantization, in a worker) · Vitest · React Testing Library · Playwright

![Editor screenshot](docs/screenshot.png)

---

## Features

| Area | What you can do |
| --- | --- |
| **Open** | Open button, drag & drop anywhere, `Ctrl/⌘+O`, or "Open with" once installed as an app (File Handling API). |
| **Pages sidebar** | Virtualized, lazily rendered thumbnails with page numbers; click, `Ctrl/⌘`-click and `Shift`-click selection; checkboxes; Select all / Deselect; per-page delete and "insert blank page after" buttons. |
| **Delete pages** | Delete one page instantly, or many after a confirmation dialog listing the page ranges. Deleting *every* page is refused (a PDF must have ≥ 1 page). Numbering, page count and navigation update immediately. |
| **Resize pages** | Presets A3, A4, A5, Letter, Legal or custom (mm / in / pt), portrait / landscape, apply to selected or all pages. **Scale to fit** (proportional, centered, never clips, optional margin) or **Keep scale** (centered, warns about clipping). Live before/after preview. "Restore original size" at any time. |
| **Add pages** | Blank pages at the beginning, before/after the current page, after any page number, or at the end; 1–500 at a time; any preset or custom size and orientation; "match current page size". |
| **Viewer** | Single-page preview with previous/next, page number input, zoom in/out, zoom presets, fit page, fit width, keyboard navigation. |
| **Undo / redo** | Every edit (delete, add, resize, restore size) — buttons with descriptive tooltips, `Ctrl/⌘+Z`, `Ctrl/⌘+Shift+Z`, `Ctrl+Y`. |
| **Download** | Choose the output file name; the PDF is built in a Web Worker, re-opened and validated (page count and sizes) before the download starts. The original file is never modified. |
| **Offline** | Installable PWA. A status pill shows *Preparing offline mode…* → *Offline ready*, plus an online/offline indicator and an update prompt. |

**Image Tools** (`#/images`, [full guide](docs/IMAGE_TOOLS.md)):

| Area | What you can do |
| --- | --- |
| **Add** | Pick images or whole folders, or drop files and folders. Nested sub-folders are scanned; unsupported and hidden files are skipped and counted. You can add more while a batch runs. |
| **Settings** | Presets *Balanced* (default), *High quality*, *Maximum compression*. Output as the original format, JPEG or WebP. Quality slider. Max width/height (never enlarges, keeps the aspect ratio) or keep the original dimensions. Remove EXIF (default). JPEG background colour for transparency. Keep the original when it's already smaller. |
| **Processing** | Runs in parallel Web Workers with pause, resume and cancel. A broken image fails alone. EXIF orientation is applied automatically. |
| **Dashboard** | Total, processed, remaining and failed; original and compressed size, space saved and % reduction; live status; per-image status, dimensions and sizes. |
| **Export** | Per-image download. **Download all (ZIP)** keeps the folder structure and splits automatically beyond ZIP limits. **Save to folder** writes into a *new* sub-folder (Chrome/Edge). Duplicate names get `(2)`, `(3)`… Originals are never modified. |

PDF keyboard shortcuts (active in PDF Tools): `Ctrl/⌘+O` open · `Ctrl/⌘+S` download · `Ctrl/⌘+Z` / `Ctrl/⌘+Shift+Z` / `Ctrl+Y` undo/redo · `Ctrl/⌘+A` select all · `Del`/`Backspace` delete selection · `Esc` clear selection · `←`/`→`/`PgUp`/`PgDn`/`Home`/`End` navigate · `+`/`-` zoom.

---

## Quick start

Requirements: **Node.js ≥ 22.13** (required by pdfjs-dist 5) and npm.

```bash
cd pdf-image-editor
npm install
npm run dev          # http://localhost:5173 (no service worker in dev mode)
```

### Build & preview the production app

```bash
npm run build        # type-check + production build into dist/ (incl. service worker)
npm run preview      # serves dist/ on http://localhost:4173
```

Open the preview once, wait for the **Offline ready** indicator, then disconnect: the app keeps working.

### Deploying

`dist/` is a fully static site with a relative base path. It works at a domain root or under a sub-path, on any static host served over **HTTPS** (or `localhost`). Offline mode and "Save to folder" need a secure context. Opening `dist/index.html` from disk (`file://`) does **not** work.

**GitHub Pages.** The built app is published on the `claude/gh-pages` branch. In **Settings → Pages**, set *Source* to *Deploy from a branch*, *Branch* to `claude/gh-pages` and the folder to `/ (root)`. To publish a new version:

```bash
npm run build
git worktree add ../pages claude/gh-pages
rm -rf ../pages/* && cp -r dist/. ../pages/ && touch ../pages/.nojekyll
cd ../pages && git add -A && git commit -m "Publish" && git push && cd - && git worktree remove ../pages
```

**Netlify, Cloudflare Pages or Vercel.** Use the build command `npm run build` and the output directory `dist`.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server with HMR. |
| `npm run build` | Copies PDF.js runtime data, type-checks (`tsc -b`) and builds `dist/` with the service worker. |
| `npm run preview` | Serves the production build. |
| `npm run typecheck` | TypeScript, strict mode. |
| `npm run lint` | ESLint (typescript-eslint, react-hooks). |
| `npm test` | Vitest unit + integration tests. |
| `npm run test:e2e` | Playwright end-to-end tests against the production build (run `npm run build` first). |
| `npm run test:all` | lint → typecheck → unit/integration → build → e2e. |
| `npm run fixtures` | Regenerates the test PDFs in `tests/fixtures/generated/` (also done automatically by the test runners). |

For Playwright you need a Chromium build: `npx playwright install chromium` (once).

---

## Architecture

An interview / study guide is in **[docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md)**. The full design is in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**, and Image Tools details are in **[docs/IMAGE_TOOLS.md](docs/IMAGE_TOOLS.md)**.

```
src/
  App.tsx, main.tsx            app root: section routing (#/pdf, #/images), drag & drop, dialogs, shortcuts
  components/
    layout/AppShell.tsx         top toolbar + 3-column editor or empty state
    toolbar/                    TopToolbar, OfflineIndicator (readiness, online, install, update)
    sidebar/                    PagesSidebar (left), Inspector + PageInfoPanel (right)
    thumbnails/PageThumbnail    one memoized thumbnail
    editor/                     Workspace (main view), ViewerControls, EmptyState
    dialogs/ExportDialog
    common/                     PageCanvas (lazy, cancellable rendering), Toaster
    ui/                         shadcn/ui-style primitives (Radix + Tailwind + cva)
  features/
    delete-pages/               useRequestDelete (rules + confirmation), DeleteConfirmDialog
    resize-pages/               ResizePanel, ResizePreview
    add-pages/                  AddPagesPanel
    page-size/                  shared size/preset/orientation/unit form
    image-tools/                Image Tools module: page, components, store, lib/, workers/image-worker.ts
  hooks/                        offline readiness, online status, install prompt, shortcuts, …
  lib/
    pdf/
      pdf-loader.ts             File → bytes → (worker) analysis → PDF.js document
      pdf-analyzer.ts           pdf-lib: validation, encryption detection, page geometry
      pdf-editor.ts             pure operations on the page list (delete / insert / resize)
      pdf-exporter.ts           pdf-lib: builds + validates the output PDF
      pdf-renderer.ts           PDF.js rendering service: queue, LRU cache, cancellation
      pdf-worker-client.ts      promise API for the worker (with main-thread fallback)
      geometry.ts, page-sizes.ts, pdf-structure.ts, errors.ts, render-queue.ts, pdfjs.ts
    file/download.ts            file-name sanitizing, Blob download, object-URL cleanup
    offline/                    readiness model
  store/                        Zustand: editor-store (document + history), ui-store, toast-store
  workers/pdf-worker.ts         pdf-lib parsing/export off the UI thread
  types/document.ts             document model
```

### PDF processing

**Document model.** The original file is read once into a `Uint8Array` and never modified. The editable document is an ordered array of small, immutable *page descriptors*:

```ts
{ kind: 'source', sourceIndex: 4, resize: null | { width, height, fit, margin } }
{ kind: 'blank', width, height }
```

All edits are pure functions (`lib/pdf/pdf-editor.ts`) that return a new array. A resize is stored *relative to the original page*, so resizing twice never compounds scaling.

**Loading.** `pdf-loader.ts` reads the `File`, then:

1. **pdf-lib in a Web Worker** (`workers/pdf-worker.ts`) checks the signature, parses the file, rejects encrypted documents and reads each page's geometry: the visible area (CropBox ∩ MediaBox, normalized) and `/Rotate`.
2. **PDF.js** opens a copy for rendering. Its page count must match pdf-lib's; if two parsers disagree, the file is refused instead of risking a preview that doesn't match the export.

**Rendering.** `pdf-renderer.ts` renders descriptors with PDF.js. Resized pages are rendered from the original page and composited with *exactly the same placement math* the exporter uses (`computePlacement`), so the preview matches the downloaded file without re-generating the PDF after each edit. Blank pages are drawn by CSS. The thumbnail list is virtualized (fixed-height rows; only the visible window plus overscan is mounted), so a 2,000-page document keeps a DOM of ~15 thumbnails. A priority queue limits concurrent renders (main view first); thumbnails render only near the viewport (`IntersectionObserver`), are cached in an LRU (canvases are released on eviction), and every render is cancellable through an `AbortSignal`. Canvas size is capped at ~16.7 MP.

**Export.** `pdf-exporter.ts` (runs in the worker):

- creates a new `PDFDocument` and copies all needed source pages in **one** `copyPages` call, so fonts and images are shared rather than duplicated;
- adds blank pages at their positions and sizes;
- **resizes without touching the original content** (rather than just changing the MediaBox): the page's content streams are wrapped in
  `q  s 0 0 s tx ty cm  <crop-rect> re W n  …original content…  Q`,
  i.e. a uniform scale + translation that fits and centers the visible area on the new page, plus a clip to the original CropBox so content that used to be hidden outside it stays hidden. MediaBox/CropBox are set to the new size (Bleed/Trim/Art boxes removed), `/Rotate` is preserved (the target box is computed in unrotated space), and annotation `Rect`/`QuadPoints`/`Vertices`/`L`/`InkList` are transformed with the same matrix so links stay on their content;
- copies document metadata (title, author, subject, keywords, creation date);
- re-opens the generated bytes and verifies page count and every page size before handing them to the download.

### Undo / redo

The Zustand store keeps `past` and `future` stacks of `{ pages, selection, currentPageId, label }`. Because descriptors are immutable and untouched pages keep their object identity, a history entry costs roughly one pointer per page — PDF buffers are never duplicated. History is capped at 200 steps. Undo/redo restore the exact page objects, so cached thumbnails are reused instantly.

### Offline architecture

- **vite-plugin-pwa / Workbox `generateSW`** precaches the entire build: `index.html`, all JS chunks (app, PDF.js, the PDF.js worker, the pdf-lib worker), CSS, icons, the manifest, and all PDF.js runtime data (CMaps, standard fonts, ICC profiles, WASM image decoders — copied from `node_modules` into `public/pdfjs/` by `scripts/copy-pdfjs-assets.mjs`). Nothing is loaded from a CDN; there are no remote fonts or images.
- Navigation requests fall back to the cached `index.html`, so the app starts without a network.
- **No runtime caching**: the service worker never caches PDFs, images or any other user data. Documents and images only live in the tab's memory.
- **Image Tools shares the same service worker.** Its lazily loaded chunk and image worker are part of the same precache, so it works offline even if it was never opened online.
- The readiness pill is driven by the service worker lifecycle: *Preparing offline mode…* during the first install, *Offline ready* once all assets are cached (or when an already-installed worker controls the page), *Update available* when a new version is waiting (applied only when you choose to reload; you're warned about unsaved changes), *Offline unavailable* if installation failed, *Online only* if the browser lacks service workers.
- **Important:** offline support can only start after one successful online visit that completes the asset download. Until the indicator says *Offline ready*, the app needs the network.
- Installable as a standalone app (manifest + icons); an **Install app** button appears where the browser supports `beforeinstallprompt`.

### Privacy & security

- No uploads, backend, analytics, telemetry, accounts, cookies or third-party scripts.
- IndexedDB is not used: documents and images are never persisted. Closing the tab discards them, and you are warned if there are unsaved edits or compressed images.
- Image metadata (EXIF, including GPS) is removed by default.
- Production builds ship a strict **Content-Security-Policy** (`default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; …`), so even a bug or compromised dependency cannot send data to another origin. `referrer` is disabled.
- PDF.js runs without XFA or scripting; `eval` is not permitted.
- Object URLs for downloads are revoked after use; render canvases are released.
- The Playwright suite audits all network traffic while opening, editing and exporting a document (see below).

---

## Testing

Detailed coverage is in **[docs/TESTING.md](docs/TESTING.md)**.

| Suite | Tooling | What it covers |
| --- | --- | --- |
| Unit (`tests/unit`) | Vitest (Node) | **PDF:**<br>• Geometry, operations and undo/redo history.<br>• The analyzer.<br>• Export, verified with PDF.js, poppler and pixel checks.<br>**Images:**<br>• Format detection, presets and dimensions.<br>• Unique paths, EXIF and metadata stripping.<br>• Folder collection.<br>• Scheduler (pause, resume, cancel, error isolation).<br>• The ZIP writer, cross-checked with Python's `zipfile`.<br>• Store statistics.<br>**Dependencies:**<br>• A dependency-conflict check. |
| Integration (`tests/integration`) | Vitest + React Testing Library (jsdom) | Full PDF editor UI flows with the real store and pdf-lib. |
| End-to-end (`tests/e2e`) | Playwright (Chromium) on the production build | **PDF:**<br>• The complete workflow.<br>• A 300-page document.<br>• CSP. Offline use and a network audit.<br>**Images:**<br>• Nested folders to ZIP.<br>• JPEG/PNG/WebP/AVIF conversion and transparency.<br>• Duplicate names.<br>• Large images and EXIF orientation.<br>• Keep-original.<br>• Error isolation.<br>• Pause, resume and cancel on 120 images.<br>• A memory bound.<br>• Save to folder.<br>• Phone layout.<br>• **Image Tools offline.** |

### Latest results (`npm run test:all`)

| Step | Result |
| --- | --- |
| ESLint | 0 errors, 0 warnings |
| TypeScript (`tsc -b`, strict) | 0 errors |
| Vitest unit + integration | **92 / 92 passed** (9 files) |
| Production build | OK. The service worker precaches 406 files (5.8 MiB) |
| Playwright e2e (Chromium) | **24 / 24 passed** (9 PDF, 15 Image Tools including offline) |

PDF stress measurements (headless Chromium, production build):
- A 2,000-page PDF opens in ~2.3 s, and "resize all pages + export" takes ~3.6 s.
- A 47 MB image-heavy PDF exports in ~0.8 s.

Image Tools measurements (4 cores):
- 120 photos compress in ~1.0 s.
- A 24 MP JPEG is processed in ~0.7 s.

---

## Known limitations

- **Encrypted / password-protected PDFs are refused.** pdf-lib cannot decrypt, and editing without decrypting would produce broken output. Remove the protection first.
- The output is a new PDF built from copied pages, so **document-level structures are not carried over**: bookmarks/outlines, the interactive form dictionary (AcroForm — fields remain visible but may no longer be fillable), page labels, named destinations, tagged-PDF structure tree, attachments and document JavaScript. Page content, resources, annotations and basic metadata are preserved.
- Resizing transforms page content and common annotation geometry. Annotations' appearance streams scale with their rectangles; exotic annotation types with additional coordinate arrays may not be repositioned perfectly. `/UserUnit` is not taken into account.
- Very large files: files over 1 GB are refused; the editor warns above 150 MB. Memory use is roughly 2–3× the file size (original bytes + PDF.js copy + the worker during export).
- PDF.js needs a modern browser (current Chrome, Edge, Firefox, Safari). Older browsers get a clear "unsupported" screen.
- Offline mode requires one complete online visit first, and is unavailable where service workers are blocked (some private-browsing modes).
- Page reordering, rotation, merging, text editing and annotations are out of scope for this version.
- The PDF editor is designed for desktop and tablet widths (≥ 768 px). Image Tools also adapts to phones.
- **Image Tools** limitations (details in [docs/IMAGE_TOOLS.md](docs/IMAGE_TOOLS.md#browser-limitations)):
  - **AVIF output:** AVIF can be read but not written, because browsers can't encode it. AVIF inputs are saved as WebP, or as JPEG where WebP is unavailable.
  - **Colour:** output is sRGB; ICC profiles are not embedded.
  - **Animation and bit depth:** animated WebP keeps only its first frame, and 16-bit PNGs become 8-bit.
  - **Metadata:** EXIF can be kept only for JPEG → JPEG.
  - **Save to folder:** requires Chrome or Edge. Firefox and Safari use the ZIP download.
  - **Image size:** images larger than 268 MP after resizing are refused.
