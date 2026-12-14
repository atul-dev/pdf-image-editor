# Offline PDF Editor

A privacy-first PDF editor that runs entirely in your browser. Open a PDF from your device, **delete pages**, **resize pages** (with proper content scaling), **insert blank pages**, undo/redo any change, and download the result. Nothing is uploaded: there is no server, no account, no analytics. Once the app has been loaded once, it works **fully offline**.

**Stack:** React 19 · TypeScript (strict) · Vite 8 · Tailwind CSS 4 + shadcn/ui-style components (Radix) · Lucide · Zustand · PDF.js 5 · pdf-lib · vite-plugin-pwa/Workbox · Vitest · React Testing Library · Playwright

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

Keyboard shortcuts: `Ctrl/⌘+O` open · `Ctrl/⌘+S` download · `Ctrl/⌘+Z` / `Ctrl/⌘+Shift+Z` / `Ctrl+Y` undo/redo · `Ctrl/⌘+A` select all · `Del`/`Backspace` delete selection · `Esc` clear selection · `←`/`→`/`PgUp`/`PgDn`/`Home`/`End` navigate · `+`/`-` zoom.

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

`dist/` is a fully static site. Upload it to any static host (Nginx, Apache, GitHub Pages, Netlify, Cloudflare Pages, S3…). Requirements:

- Serve over **HTTPS** (service workers require a secure context; `localhost` is exempt).
- Serve `sw.js` and `index.html` with `Cache-Control: no-cache` so updates are detected (hashed files under `assets/` can be cached forever).
- Serve `.mjs` files as `text/javascript` and `.wasm` as `application/wasm` (most hosts do by default).
- To host under a sub-path, build with `npx vite build --base=/sub/path/`.

No server-side code, database, API keys or environment variables are needed.

---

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

```
src/
  App.tsx, main.tsx            app root: drag & drop, dialogs, shortcuts, capability check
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
- **No runtime caching**: the service worker never caches PDFs or any other user data. Documents only live in the tab's memory.
- The readiness pill is driven by the service worker lifecycle: *Preparing offline mode…* during the first install, *Offline ready* once all assets are cached (or when an already-installed worker controls the page), *Update available* when a new version is waiting (applied only when you choose to reload; you're warned about unsaved changes), *Offline unavailable* if installation failed, *Online only* if the browser lacks service workers.
- **Important:** offline support can only start after one successful online visit that completes the asset download. Until the indicator says *Offline ready*, the app needs the network.
- Installable as a standalone app (manifest + icons); an **Install app** button appears where the browser supports `beforeinstallprompt`.

### Privacy & security

- No uploads, backend, analytics, telemetry, accounts, cookies or third-party scripts. IndexedDB is not used: documents are never persisted (closing the tab discards them; you are warned if there are unsaved edits).
- Production builds ship a strict **Content-Security-Policy** (`default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; …`), so even a bug or compromised dependency cannot send data to another origin. `referrer` is disabled.
- PDF.js runs without XFA or scripting; `eval` is not permitted.
- Object URLs for downloads are revoked after use; render canvases are released.
- The Playwright suite audits all network traffic while opening, editing and exporting a document (see below).

---

## Testing

| Suite | Tooling | What it covers |
| --- | --- | --- |
| Unit (`tests/unit`) | Vitest (Node) | geometry & placement math, units/presets; delete/insert/resize/reset operations and ordering; selection + undo/redo history (incl. limits and dirty tracking); analyzer (sizes, rotation, CropBox, encrypted/corrupted/non-PDF/empty); **export** verified by re-opening output with PDF.js (page order via text labels, sizes, text positions after resize), cross-checked with poppler `pdfinfo`, pixel-level clipping check with `pdftoppm`, annotation transforms, rotated pages, 300-page performance, immutability of the original. |
| Integration (`tests/integration`) | Vitest + React Testing Library (jsdom) | Full UI flows with the real store, pdf-lib parsing and export (only PDF.js canvas rendering is stubbed): open, thumbnails, error messages, selection modes, single/multi delete with confirmation, delete-all refusal, adding pages at positions/sizes, validation, resizing with preview/clipping warning, undo/redo (buttons + shortcuts), file-name choice and export verification, export failure reporting. |
| End-to-end (`tests/e2e`) | Playwright (Chromium) on the production build | Complete workflow with a real browser download verified by PDF.js/pdf-lib/poppler; navigation & zoom; error files; 300-page document (lazy thumbnails, bulk delete, export); CSP; **offline**: wait for *Offline ready*, go offline, reload, open, edit and export; **network audit**: every request during open/edit/export must be a same-origin `GET` for a static asset, with no body and no query string. |

Test PDFs are generated by `scripts/generate-fixtures.mjs` (mixed A4/Letter/A5/Legal/landscape/custom pages, a `/Rotate 90` page, a CropBox page with hidden content, a link annotation, 300 pages, an encrypted file, a corrupted file and a non-PDF).

### Latest results (`npm run test:all`)

| Step | Result |
| --- | --- |
| ESLint | 0 errors, 0 warnings |
| TypeScript (`tsc -b`, strict) | 0 errors |
| Vitest unit + integration | **64 / 64 passed** (7 files) |
| Production build | OK — service worker precaches 404 files (5.7 MiB) |
| Playwright e2e (Chromium) | **9 / 9 passed** |

Manual stress measurements (headless Chromium, production build): a 2,000-page PDF opens in ~2.3 s, page navigation and selection respond in ~60–90 ms, and "resize all pages + export" takes ~3.6 s. A 47 MB image-heavy PDF opens in ~0.4 s and exports in ~0.8 s. JS heap stays under 100 MB.

---

## Known limitations

- **Encrypted / password-protected PDFs are refused.** pdf-lib cannot decrypt, and editing without decrypting would produce broken output. Remove the protection first.
- The output is a new PDF built from copied pages, so **document-level structures are not carried over**: bookmarks/outlines, the interactive form dictionary (AcroForm — fields remain visible but may no longer be fillable), page labels, named destinations, tagged-PDF structure tree, attachments and document JavaScript. Page content, resources, annotations and basic metadata are preserved.
- Resizing transforms page content and common annotation geometry. Annotations' appearance streams scale with their rectangles; exotic annotation types with additional coordinate arrays may not be repositioned perfectly. `/UserUnit` is not taken into account.
- Very large files: files over 1 GB are refused; the editor warns above 150 MB. Memory use is roughly 2–3× the file size (original bytes + PDF.js copy + the worker during export).
- PDF.js needs a modern browser (current Chrome, Edge, Firefox, Safari). Older browsers get a clear "unsupported" screen.
- Offline mode requires one complete online visit first, and is unavailable where service workers are blocked (some private-browsing modes).
- Page reordering, rotation, merging, text editing and annotations are out of scope for this version.
