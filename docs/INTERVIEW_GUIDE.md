# Interview Guide: Offline PDF & Image Editor

A study guide for explaining this project in an interview. It covers:
- What it is and why it was built.
- How it is built, and what each tool does.
- The hard problems and how they were solved.
- How it is tested and deployed.
- Definitions, numbers to quote, and practice questions with answers.

Live app: https://atul-dev.github.io/pdf-image-editor/
Repository: https://github.com/atul-dev/pdf-image-editor

Related docs:
- [ARCHITECTURE.md](ARCHITECTURE.md): design detail.
- [IMAGE_TOOLS.md](IMAGE_TOOLS.md): image module.
- [TESTING.md](TESTING.md): test coverage.

> **Be honest about how it was made.** This project was built with an AI coding assistant (Claude Code). If you're asked, say so, and show that you understand every decision below. Interviewers care more about whether you can explain and defend the design than about who typed it.

---

## 1. The 30-second pitch

> "It's a privacy-first PDF editor and batch image compressor that runs entirely in the browser. You can delete, resize and add PDF pages, or compress, resize and convert thousands of images at once. Nothing is ever uploaded: there's no backend at all. After the first visit it works fully offline, because it's a Progressive Web App with a service worker that caches the whole application. Heavy work runs in Web Workers so the UI stays responsive. It's React and TypeScript, tested with Vitest and Playwright, and deployed to GitHub Pages with GitHub Actions."

## 2. The 2-minute version

- **Problem.** Most online PDF and image tools upload your files to a server, which is a privacy risk for contracts, IDs or personal photos.
- **Solution.** Do all processing in the browser with JavaScript libraries and native browser APIs, so files never leave the device.
- **Two tools in one app:**
  - **PDF Tools:** delete, resize and add blank pages, with undo/redo and a live preview, then download the new PDF.
  - **Image Tools:** drop images or whole folders, choose a preset, compress in parallel, then download one file, a ZIP that keeps the folder structure, or save straight to a folder.
- **Offline.** A service worker precaches every file the app needs, so it opens and works with no internet.
- **Quality.**
  - **Code checks:** strict TypeScript, ESLint.
  - **Tests:** 92 unit/integration tests and 24 end-to-end browser tests, including offline tests and a network audit that proves no file data leaves the browser.
- **Deployment.** A static site, built by a GitHub Actions workflow and published to GitHub Pages.

---

## 3. Requirements (the "spec")

| Category | Requirement |
| --- | --- |
| Privacy | No uploads, no backend, no analytics, no CDN, no remote fonts; files never leave the device |
| Offline | Works with no internet after the first visit |
| PDF | Delete pages, resize pages (with correct content scaling), add blank pages, undo/redo, export |
| Images | JPEG/PNG/WebP/AVIF in. JPEG/WebP/original out. Presets, quality, max size, strip EXIF, JPEG background colour |
| Scale | PDFs with thousands of pages; batches of thousands of images |
| UX | Desktop-first, works on tablets; Image Tools also works on phones |
| Engineering | TypeScript, automated tests, documentation, no fake buttons |

## 4. How it was built (timeline / plan)

1. **Plan and architecture.**
   - Chose a "client-only" architecture: React UI, a Zustand state store, pdf-lib for writing PDFs, PDF.js for rendering them.
   - Designed a document model that never modifies the original file (section 7).
2. **PDF core logic as pure functions.** Delete, insert and resize are functions with no side effects, which makes them easy to unit-test.
3. **Workers.** Moved PDF parsing and export into a Web Worker so big files don't freeze the page.
4. **UI.** Toolbar, thumbnail sidebar, page viewer, inspector panels, dialogs, toasts, keyboard shortcuts.
5. **PWA / offline.** Service worker precaching, an offline readiness indicator, an update prompt.
6. **Testing.** Generated test PDFs, unit tests, React Testing Library flows, Playwright end-to-end, offline and network audit.
7. **Performance pass.** Virtualized the thumbnail list after measuring a 2,000-page PDF.
8. **Image Tools extension.**
   - Added as an isolated module (`src/features/image-tools/`) without rewriting the app.
   - Shares the same service worker and design.
9. **Deployment.**
   - Fixed the build for GitHub Pages sub-paths.
   - Added a GitHub Actions workflow.

---

## 5. Tech stack: what each tool does and why

### Core

| Tool | What it does here | Why this choice |
| --- | --- | --- |
| **React 19** | Builds the user interface from components | Industry standard, huge ecosystem, good for interactive UIs |
| **TypeScript (strict)** | Adds static types to JavaScript | Catches bugs at compile time; documents data shapes such as page descriptors |
| **Vite 8** | Dev server and production bundler | Very fast; built-in support for Web Workers and code splitting |
| **Zustand** | Global state store (PDF editor, Image Tools, UI, toasts) | Tiny and simple, no boilerplate; easy to read and update outside React (from workers and callbacks) |

### PDF

| Tool | What it does here | Why |
| --- | --- | --- |
| **pdf-lib** | Reads the PDF structure and **writes** the new PDF (copies pages, resizes, adds blank pages, metadata) | Pure JavaScript, can create and modify PDFs; runs in a worker |
| **PDF.js (pdfjs-dist)** | **Renders** pages to `<canvas>` for thumbnails and the main view | Mozilla's renderer (used in Firefox); best rendering accuracy |

*Why two PDF libraries?* PDF.js is excellent at **displaying** PDFs but can't edit them; pdf-lib can **edit** them but can't display them. The app loads the file with both, and refuses the file if they disagree on the page count.

### Images

| Tool | What it does here | Why |
| --- | --- | --- |
| **`createImageBitmap`** (browser API) | Decodes JPEG/PNG/WebP/AVIF, applying EXIF rotation | Native, fast, works inside workers |
| **`OffscreenCanvas`** (browser API) | Resizes and encodes images to JPEG/WebP/PNG inside a worker | Canvas drawing without the page's DOM, so it runs off the main thread |
| **UPNG.js** (+ pako) | Reduces PNG colours (quantization) so PNGs actually get smaller | Browsers can only write lossless PNG, which rarely shrinks files |
| **Own ZIP writer + CRC-32** | Builds the ZIP download | Avoids a dependency; can reference existing Blobs instead of copying them, so memory stays flat |
| **File System Access API** | "Save to folder" (Chrome/Edge) | Writes results straight to disk; ZIP is the fallback elsewhere |

### UI

| Tool | What it does here |
| --- | --- |
| **Tailwind CSS 4** | Utility CSS classes for styling |
| **shadcn/ui-style components on Radix UI** | Accessible primitives (dialogs, tabs, tooltips, checkboxes, toggle groups), styled with Tailwind |
| **class-variance-authority, clsx, tailwind-merge** | Build component variants and merge class names safely |
| **Lucide** | Icons |

### Offline / PWA

| Tool | What it does here |
| --- | --- |
| **vite-plugin-pwa** | Generates the service worker and web app manifest at build time |
| **Workbox** | The service-worker library underneath; precaches every build file |
| **workbox-window** | Registers the service worker from the page and reports its state (installing, ready, update available) |

### Quality and testing

| Tool | What it does here |
| --- | --- |
| **Vitest** | Runs unit and integration tests (fast, Vite-native) |
| **React Testing Library + jsdom** | Tests UI flows the way a user would (click buttons, read text) in a simulated DOM |
| **Playwright** | Drives a real Chromium browser against the production build: downloads, offline mode, network audit, screenshots |
| **ESLint + typescript-eslint + react-hooks plugin** | Static analysis: catches hook misuse and unused code |
| **Prettier** | Code formatting (config in `.prettierrc.json`, run with `npx prettier`) |
| **poppler (`pdfinfo`, `pdftoppm`)** | Independent PDF tools used in tests to cross-check exported PDFs |

### Deployment

| Tool | What it does here |
| --- | --- |
| **GitHub Actions** | Workflow `.github/workflows/pages.yml`: install, build, upload, deploy on every push |
| **GitHub Pages** | Hosts the static site over HTTPS (required for service workers) |

---

## 6. Project structure

```
src/
  App.tsx                      root: section routing (#/pdf, #/images), drag & drop, shortcuts
  components/                  shared UI (toolbar, sidebar, viewer, dialogs, ui primitives)
  features/
    delete-pages/ resize-pages/ add-pages/ page-size/   PDF features
    image-tools/                                         the whole image module
  lib/pdf/                     PDF logic: loader, analyzer, editor (pure ops), exporter, renderer
  store/                       Zustand stores
  workers/pdf-worker.ts        pdf-lib in a background thread
tests/  unit/  integration/  e2e/   test suites
scripts/                       fixture generators, PDF.js asset copy, icon generation
.github/workflows/pages.yml    CI deploy
```

About 6,700 lines of application code and 2,400 lines of tests.

---

## 7. Key design decisions (the "why" questions)

### 7.1 Document model: immutable page descriptors
The original PDF bytes are **never modified**. The document is an array of small objects:

```ts
{ kind: 'source', sourceIndex: 4, resize: null | { width, height, fit, margin } }
{ kind: 'blank', width, height }
```

- Deleting a page removes one descriptor. Adding a page inserts a `blank` descriptor.
- Resizing stores the target size *relative to the original page*, so resizing twice never compounds the scaling.
- The real PDF is only built when you click **Download**.

### 7.2 Undo/redo
- **Snapshots:** each edit pushes a snapshot of the descriptor array onto a `past` stack; undo moves it to `future`.
- **Cheap memory:** descriptors are immutable and untouched pages keep the same object, so a snapshot is roughly one pointer per page. The PDF is never duplicated.
- **Limit:** history is capped at 200 steps.

### 7.3 Resizing pages correctly
Changing the page box alone would crop or misplace content. Instead, the exporter wraps the page's drawing commands in a **transformation matrix**:

```
q  s 0 0 s tx ty cm  <clip rect> re W n   …original content…   Q
```

- **Scale and centre:** scale by `s`, then move by `(tx, ty)`, so the content fits centred on the new size.
- **Clip:** a clip keeps previously hidden content hidden.
- **Annotations:** links and other annotations are moved with the same matrix.
- **Matching preview:** the preview uses the **same placement function** (`computePlacement`), so what you see is what you download.

### 7.4 Web Workers
- **Why:** JavaScript runs on one main thread. Parsing a 50 MB PDF or encoding a 24-megapixel photo there would freeze the page.
- **PDF:** pdf-lib runs in `pdf-worker.ts`.
- **Images:** a **pool** of workers (CPU cores − 1, max 4) runs `image-worker.ts`.
- **No copying:** files are passed as `File`/`Blob` handles, which share memory instead of copying bytes.

### 7.5 Batch scheduler (Image Tools)
`BatchScheduler` is a queue with bounded concurrency:
- **Concurrency limit:** at most N jobs run at once.
- **Pause:** stops starting new jobs; running ones finish.
- **Cancel:** terminates busy workers immediately, because decoding can't be interrupted otherwise.
- **Error isolation:** one broken image fails alone and the batch continues.
- **Late additions:** jobs can be added while the batch is running.

### 7.6 Memory efficiency at scale
- **Virtualized lists:** thumbnails and image rows only render what's on screen, so a 2,000-page PDF keeps about 15 thumbnails in the DOM.
- **PDF renders:** an LRU cache of rendered thumbnails, and cancellable renders through `AbortSignal`.
- **Image results:** results are stored as **Blobs**, which the browser keeps outside the JS heap.
- **ZIP:** built from **references** to those Blobs, never one giant copied buffer.
- **UI updates:** progress updates are batched every 100 ms, so 1,000 images don't cause 1,000 re-renders.

### 7.7 Offline (PWA)
- **Precache:** the build generates a service worker that **precaches** every file: HTML, JS, CSS, icons, the PDF.js fonts/CMaps/WASM, and the image worker.
- **Offline start:** navigation falls back to the cached `index.html`, so the app starts offline.
- **No runtime caching:** user files are never cached by the service worker.
- **Shared worker:** Image Tools uses the **same** service worker; there is no second one.

### 7.8 Privacy enforced, not just promised
- **CSP:** a strict **Content-Security-Policy** (`connect-src 'self'`) makes the browser block any request to another domain, even from a buggy dependency.
- **Tests:** Playwright tests record every network request during editing and assert that nothing left the origin.
- **EXIF:** image EXIF data, including GPS location, is removed by default.

### 7.9 Isolation of the image module
Image Tools lives in its own folder:
- **No coupling:** it doesn't import PDF code, and the PDF code doesn't import it.
- **Lazy loading:** it's loaded only when the tab is opened (code splitting), but it's still precached for offline use.
- This followed the requirement "extend, don't rewrite."

---

## 8. Hard problems solved (great interview stories)

Use the **STAR** format (Situation, Task, Action, Result).

1. **2,000-page PDF was slow.**
   - *Situation:* every click took about 1.8 s with a 2,000-page document.
   - *Action:* measured, found thousands of thumbnail DOM nodes, and implemented list **virtualization**.
   - *Result:* about 60–90 ms per interaction.
   - *Follow-up bug:* the list then wouldn't scroll, because padding was placed on the scroll container. Moving it to an inner element fixed it, and a regression test was added.
2. **Encrypted PDFs weren't detected.** pdf-lib's error class failed `instanceof` checks across bundles. Fixed by loading with `ignoreEncryption: true` and checking the `isEncrypted` flag explicitly.
3. **Offline mode didn't work on the first visit.** The new service worker didn't control the already-open page. Fixed with `clientsClaim: true`, while updates still wait for the user to accept them.
4. **WebP was silently disabled.**
   - *Bug:* the feature-detection code called `convertToBlob` on a canvas without a drawing context, which throws, so the app thought WebP wasn't supported and quietly saved JPEGs.
   - *Found by:* an end-to-end test that checked the real output format.
   - *Lesson:* test outputs, not just "no error."
5. **"Paused" showed too early.** A flaky test revealed that the status could say *Paused* while images were still finishing. Fixed by tracking in-flight jobs and flushing results before showing *Paused*. It then passed 10 out of 10 repeated runs.
6. **Blank page on GitHub Pages.**
   - *Cause 1:* Pages was serving the **source** code (`src/main.tsx`), which browsers can't run.
   - *Cause 2:* the build assumed the site root `/`, but Pages serves at `/pdf-image-editor/`.
   - *Fix:* a relative `base: './'`, plus a GitHub Actions workflow that builds before publishing.
7. **Rotated phone photos.**
   - *Problem:* photos store "rotate 90°" in EXIF. Copying EXIF after the browser already applied the rotation would rotate them twice.
   - *Fix:* reset the orientation tag to 1.
   - *Guard:* never strip EXIF from a kept original that relies on it.

---

## 9. Testing strategy

**Testing pyramid:**

| Level | Count | What |
| --- | --- | --- |
| Unit (Vitest) | many fast tests | Pure functions: geometry, page operations, undo history, formats, paths, EXIF, ZIP, scheduler |
| Integration (React Testing Library) | full UI flows | Open → select → delete → resize → export, with the real store and pdf-lib |
| End-to-end (Playwright) | 24 | Real browser and production build: downloads verified by independent tools, offline, network audit, 300-page PDF, 120-image batch, memory bound, mobile layout |

**Notable techniques:**
- **Generated fixtures.** Test PDFs and images are created by scripts (labelled pages, rotated pages, corrupt files, a 24 MP photo, nested folders), so tests are reproducible.
- **Independent verification.**
  - Exported PDFs are re-opened with PDF.js and checked with poppler.
  - ZIPs are checked with Python's `zipfile`.
  - Images are decoded again and their pixels sampled.
- **Offline test.** Load the app, switch the browser offline, reload, and do real work.
- **Dependency test.** `npm ls` must report no conflicts, and React, pdf-lib and others must exist exactly once.
- **Command:** `npm run test:all` runs lint → typecheck → unit → build → end-to-end.

## 10. Deployment pipeline

```
git push → GitHub Actions (pages.yml)
  checkout → setup Node 22 → npm ci → npm run build → upload dist/ → deploy-pages
→ https://atul-dev.github.io/pdf-image-editor/
```

- **Static output:** the build output (`dist/`) is fully static, so it can be hosted on any static host (Netlify, Cloudflare Pages, Vercel).
- **HTTPS:** service workers require HTTPS or `localhost`.

---

## 11. Numbers to remember

| Metric | Value |
| --- | --- |
| Tests | 92 unit/integration + 24 end-to-end, all passing |
| 2,000-page PDF | opens ~2.3 s, interactions ~60–90 ms, resize-all + export ~3.6 s |
| 47 MB PDF | export ~0.8 s |
| 120 images | compressed in ~1.0 s (−51% size) |
| 24 MP photo | 9.0 MB → 1.4 MB in ~0.7 s |
| Offline precache | 406 files, ~5.8 MB |
| Image worker bundle | ~70 KB (~25 KB gzipped) |
| Code size | ~6,700 lines of app code, ~2,400 lines of tests |

---

## 12. Glossary (definitions)

| Term | Definition |
| --- | --- |
| **SPA (Single-Page Application)** | A web app that loads once and updates the page with JavaScript instead of loading new pages from a server. |
| **PWA (Progressive Web App)** | A website that can be installed like an app and work offline, using a service worker and a manifest. |
| **Service worker** | A background script the browser runs between the page and the network. Here it serves cached files so the app works offline. |
| **Precache** | Downloading and storing all app files during service-worker installation, before they're needed. |
| **Web App Manifest** | A JSON file describing the app's name, icons and start URL so it can be installed. |
| **Web Worker** | A background thread for JavaScript, so heavy work doesn't freeze the UI. |
| **Main thread** | The single thread that runs page JavaScript and draws the UI. Blocking it makes the page freeze. |
| **OffscreenCanvas** | A canvas that works without the DOM, so it can be used inside a worker. |
| **Blob / File** | Browser objects representing raw binary data (a File is a Blob with a name). |
| **Object URL** | A temporary `blob:` URL pointing to a Blob, used to trigger downloads. |
| **Structured clone** | How data is passed to workers. Blobs are shared by reference, not copied. |
| **Content-Security-Policy (CSP)** | A browser security rule listing what the page may load or connect to. |
| **Virtualization (windowing)** | Rendering only the list items visible on screen. |
| **LRU cache** | "Least Recently Used": a size-limited cache that evicts what hasn't been used longest. |
| **Code splitting / lazy loading** | Splitting the bundle so parts load only when needed (`React.lazy`). |
| **State management** | Where app data lives and how the UI reacts to changes (here, Zustand stores). |
| **Immutable data** | Data that is never changed in place; updates create new copies. This makes undo and change detection easy. |
| **Pure function** | A function whose output depends only on its inputs and which has no side effects; easy to test. |
| **Transformation matrix (`cm`)** | A PDF operator that scales, rotates or moves everything drawn after it. |
| **MediaBox / CropBox** | PDF page boxes: the physical page size, and the visible area. |
| **EXIF** | Metadata in photos (camera, date, GPS, orientation). |
| **Lossy vs lossless** | Lossy (JPEG/WebP) discards detail for small size; lossless (PNG) keeps every pixel. |
| **Quantization (PNG)** | Reducing an image to a limited colour palette (e.g. 256 colours) to make PNGs smaller. |
| **CRC-32** | A checksum stored in ZIP files to detect corruption. |
| **Concurrency limit** | The maximum number of tasks running at the same time. |
| **Error isolation** | One failure doesn't stop other work. |
| **AbortController / AbortSignal** | The standard browser way to cancel async work. |
| **CI/CD** | Continuous Integration/Deployment: automatic build, test and deploy on every push. |
| **End-to-end (E2E) test** | A test that drives the real app in a real browser like a user. |
| **Fixture** | Prepared test data (here, generated PDFs and images). |
| **Regression test** | A test added after fixing a bug so it can't come back unnoticed. |
| **Flaky test** | A test that sometimes passes and sometimes fails, often revealing a timing bug. |
| **Base path** | The URL folder an app is served from (`/pdf-image-editor/` on GitHub Pages). |

---

## 13. Practice interview questions and answers

**Q: Why no backend?**
Privacy and simplicity. Files never leave the device, so there's no server to secure, no storage costs, and no GDPR data-processing concerns. Modern browsers are powerful enough with workers and native codecs.

**Q: How do you guarantee files aren't uploaded?**
In three layers:
- There's no code that sends data.
- A Content-Security-Policy with `connect-src 'self'` blocks requests to other domains.
- Automated Playwright tests record every network request and fail if anything leaves the origin.

**Q: How does offline mode work?**
- **Install:** on the first visit, a Workbox service worker precaches every build file.
- **Later visits:** the service worker answers requests from the cache, so the app loads with no network.
- **Status:** the UI shows "Offline ready" when caching is complete.
- **Updates:** new versions wait until the user accepts them.

**Q: Why Web Workers?**
JavaScript is single-threaded. Parsing large PDFs or encoding big images would freeze the UI. Workers run that work in parallel threads.

**Q: Why Zustand instead of Redux or Context?**
- It has less boilerplate than Redux.
- It avoids the re-render problems of a big React Context.
- Its state can be read and updated outside React, which suits worker callbacks.

**Q: How does undo/redo work, and isn't it memory-heavy?**
It uses past/future stacks of immutable page-descriptor arrays. Unchanged pages are shared between snapshots, so each step costs very little memory. The PDF bytes are never copied.

**Q: How did you make large PDFs fast?**
- Virtualized the thumbnail list.
- Lazy-rendered thumbnails near the viewport.
- An LRU cache for rendered thumbnails.
- A render queue that prioritizes the main page.
- Cancellable renders.
- Parsing and export moved to a worker.

**Q: How do you process 1,000 images without running out of memory?**
- A bounded worker pool, with one image per worker at a time.
- Bitmaps are freed immediately after encoding.
- Results are kept as Blobs outside the JS heap.
- A virtualized list.
- Batched UI updates.
- A ZIP built from Blob references.

**Q: What happens if one image is corrupt?**
That image fails with a clear message and the rest continue (error isolation). If a worker crashes, it's replaced automatically.

**Q: How did you test it?**
- **Unit tests** for pure logic.
- **React Testing Library** for UI flows.
- **Playwright** against the production build: real downloads verified with independent tools, offline mode, a network audit, and large batches.
- **Command:** everything runs with `npm run test:all`.

**Q: What was the hardest bug?**
Pick one from section 8. The WebP detection bug is a good one: it failed silently, and it shows why tests should verify actual outputs.

**Q: What are the limitations?**
- No browser can encode AVIF from a canvas, so AVIF inputs are saved as WebP.
- "Save to folder" only works in Chrome/Edge.
- Encrypted PDFs aren't supported.
- Bookmarks and form fields aren't carried over on PDF export.

**Q: What would you add next?**
Each of these would follow the same pattern: a pure function plus worker execution plus tests.
- PDF page reordering (drag and drop) and rotation.
- Merging PDFs.
- Images-to-PDF.
- A WebAssembly AVIF encoder.
- Dark mode.

**Q: How is it deployed?**
A GitHub Actions workflow runs `npm ci` and `npm run build` on every push, then publishes `dist/` to GitHub Pages. The build uses a relative base path so it works under `/pdf-image-editor/`.

---

## 14. How to demo it (2 minutes)

1. Open the live site and point out the **Offline ready** badge.
2. **PDF Tools:**
   - Open a PDF.
   - Delete a page, resize all pages to A4, and add a blank page.
   - Press Ctrl+Z to show undo.
   - Download.
3. **Image Tools:**
   - Drop a folder of photos and choose **Maximum compression**.
   - Start, then pause and resume.
   - Show the space saved, then download the ZIP and show that the folders are preserved.
4. Turn off Wi-Fi (or use DevTools → Network → Offline), reload, and show that it still works.
5. Open DevTools → Network to show that no file was uploaded.
