# Image Tools: offline batch image compressor

Image Tools is the second section of the app, next to **PDF Tools**. It compresses, resizes and converts images in bulk. All of the work happens in the browser on your device: images are never uploaded, nothing is sent to a server, and it works without an internet connection.

![Image Tools screenshot](image-tools.png)

Open it from the **Image Tools** tab in the top bar, or go to `#/images`. The installed app also has an "Image Tools" shortcut.

## Using it

1. **Add images.** You can:
   - Click **Add images** or **Add folder**.
   - Drop files or whole folders anywhere on the page. Nested sub-folders are scanned recursively.
   - Add more images while a batch is running; they join the batch.
2. **Choose settings** in the left panel (see below).
3. Click **Compress N images**. Use **Pause**, **Resume** and **Cancel** at any time.
4. **Save the results.** Pick one:
   - Use the per-image download button.
   - Use **Download all (ZIP)**, which keeps the folder structure.
   - Use **Save to folder**, which writes straight to disk where the browser supports it.

The dashboard shows:
- Counts: total, processed, remaining and failed.
- Sizes: original size, compressed size, space saved, and the percentage reduction.
- A progress bar and the current status, for example "Compressing album/beach.jpg and 2 more…".

Each row in the list shows:
- Its status: waiting, compressing, done, original kept, failed or cancelled.
- The dimensions before and after.
- The size before and after.
- Any note, such as "AVIF can't be encoded in the browser; saved as WebP".

## Formats

| Input | Output: Original format | Output: JPEG | Output: WebP |
| --- | --- | --- | --- |
| JPEG (`.jpg .jpeg .jpe .jfif`) | JPEG | JPEG | WebP |
| PNG | PNG (lossless or palette, see Quality) | JPEG, with background fill | WebP, keeps transparency |
| WebP | WebP | JPEG, with background fill | WebP |
| AVIF | **WebP**: browsers cannot encode AVIF | JPEG | WebP |

- **Content is checked, not just the extension.** The real format is read from the file's signature, so a text file renamed to `.png` fails with a clear message.
- **Fallback without WebP encoding.** Some Safari versions can't encode WebP. There, WebP output falls back to JPEG, and the format menu marks WebP as unsupported.
- **AVIF decoding** needs Chrome 85+, Firefox 93+ or Safari 16.4+. Elsewhere, AVIF files fail with a clear message.

## Settings

| Setting | Effect |
| --- | --- |
| **Preset** | **Balanced** (default): quality 80, longest side capped at 3840 px (4K). **High quality**: quality 92, original dimensions. **Maximum compression**: quality 60, capped at 1920 px. Editing any value switches to *Custom*. |
| **Format** | Original format, JPEG or WebP. |
| **Quality** | 10–100. For JPEG and WebP it is the encoder quality. PNG has no quality setting, so the value picks a mode: 90 or more is lossless; 70–89 uses a 256-colour palette; 50–69 uses 128 colours; lower uses 64 colours. |
| **Preserve original dimensions** | Never resize. |
| **Max width / height** | Larger images are scaled down to fit inside the box. The aspect ratio is kept, and images are **never enlarged**. |
| **Remove EXIF metadata** | On by default. Removes camera data, GPS position, dates and so on. When off, EXIF is copied over for JPEG → JPEG; other outputs can't carry it, and the row says so. |
| **Keep original if it's already smaller** | On by default. If re-encoding would not shrink an image, the original bytes are kept and the row shows "Original kept". This only happens when the format and dimensions don't change. With *Remove EXIF* on, the kept original has its metadata stripped losslessly: JPEG APP1/APP13/COM segments and PNG text/time chunks. If that can't be done safely, the re-encoded image is used instead. |
| **JPEG background** | The colour used under transparent areas when the output is JPEG. White by default. |

### EXIF orientation

- **Upright output.** Phone photos are often stored sideways with an EXIF *Orientation* tag. Images are decoded with the orientation applied (`imageOrientation: 'from-image'`), so output is always upright.
- **Kept metadata is corrected.** When EXIF is kept, its Orientation is reset to 1, so viewers don't rotate the image a second time.
- **Rotated originals are never kept with metadata stripped.** Without the tag they would display rotated.

### How to change compression quality

- **Defaults and presets:** edit `PRESETS` in `src/features/image-tools/lib/presets.ts`. Each preset sets `quality` (0–1), `maxWidth`, `maxHeight` and `preserveDimensions`. `DEFAULT_SETTINGS` in the same file sets the initial format, metadata and background options.
- **PNG palette sizes:** change `pngColorsForQuality()` in the same file. It returns `0` for lossless; otherwise it returns the number of colours (2–256) passed to UPNG's quantizer.

### How to add a format

1. Extend `InputFormat` in `lib/types.ts`.
2. In `lib/formats.ts`, add the extensions to `BY_EXTENSION`, the MIME type to `BY_MIME`, `MIME` and `EXTENSION`, and a signature check to `sniffFormat()`.
3. Update the input `accept` list in `ACCEPT_ATTRIBUTE`.
4. Choose how the format is produced in `resolveOutput()`. If the browser can encode it with `canvas.convertToBlob({ type })`, nothing else is needed. If it can't, map it to a fallback with a `note`, as AVIF does.
5. For a new *output* option, extend `OutputFormat` and the select in `components/SettingsPanel.tsx`.
6. Add a fixture in `scripts/generate-image-fixtures.mjs` and a test case in `tests/e2e/image-tools.spec.ts`.

## Saving results

- **Individual downloads.** The file keeps its name, with the new extension if the format changed.
- **ZIP.**
  - **Structure:** the archive is `compressed-images.zip`, and every image keeps its relative path (`album/2024/summer/mountain.jpeg`).
  - **No compression:** files are stored without re-compression (images are already compressed). The archive is assembled from references to the result Blobs, so it is never copied into one big buffer.
  - **Size limits:** classic ZIP allows at most 65,535 files and 4 GB per archive. Bigger batches are split into `compressed-images-part-1.zip`, `-part-2.zip`, …
- **Save to folder** (File System Access API: Chrome, Edge, Opera).
  - **New sub-folder:** you pick a folder and the app creates a **new** sub-folder in it, named `compressed-images`, or `compressed-images (2)` if that name exists. All results go there, keeping the structure. Nothing that already exists, including your originals, is ever overwritten.
  - **Fallback:** where the API is missing (Firefox, Safari), the button is hidden and ZIP is the fallback.
- **Duplicate names.** Two inputs can map to the same output name: two `photo.jpg` files dropped from different places, or `a.png` and `a.jpg` both converted to `a.webp`. They get unique names: `photo.jpg`, `photo (2).jpg`, … Names are compared case-insensitively, matching Windows and macOS file systems.
- **Originals are never touched.** Browsers cannot write to the files you selected, and the app never asks for write access to them.

Results live only in memory. Closing or reloading the tab discards them, and you are warned first.

## Performance and memory

- **Background work.**
  - **Workers:** images are processed in dedicated Web Workers using `createImageBitmap` and `OffscreenCanvas`, so the UI stays responsive.
  - **Worker count:** `hardwareConcurrency − 1`, capped at 4, or 2 on devices reporting ≤ 4 GB of memory.
  - **Fallback:** browsers without `OffscreenCanvas` use the same encoder on the main thread, one image at a time.
- **Incremental processing.**
  - **Reads:** files are only read when their turn comes.
  - **Release:** each worker handles one image at a time and releases the decoded bitmap and canvas right after encoding.
  - **Results:** results are Blobs, which the browser stores outside the JS heap and can page to disk.
- **Large batches.**
  - **List:** the list is virtualized, so only visible rows exist in the DOM.
  - **Updates:** progress updates are batched every 100 ms, so thousands of images don't cause thousands of re-renders.
- **Error isolation.**
  - **Per image:** a damaged image, unsupported file or out-of-memory error fails only that image.
  - **Worker crash:** a crashed worker is replaced automatically.
- **Cancel.**
  - **Running images:** cancel stops running workers immediately.
  - **Unstarted images:** images that hadn't started are marked *Cancelled*, and finished results are kept.
  - **Restart:** **Compress** picks up the cancelled images again.
- **Size limit.** Images whose output would exceed 268 megapixels (16384²) are refused, because browsers can't allocate such canvases. Set a maximum size to shrink them.

Measured on headless Chromium with 4 cores, production build:
- 120 photos of 640×480 compress in about 1.0 s: 19.1 MB → 9.4 MB, −51%.
- A 24-megapixel JPEG (9.0 MB) is downscaled to 3840×2560 and compressed to 1.4 MB in about 0.7 s.
- The JS heap grows by less than 60 MB across a 121-image batch (asserted in the e2e suite).

## Browser limitations

| Capability | Chrome / Edge | Firefox | Safari |
| --- | --- | --- | --- |
| Worker processing (`OffscreenCanvas`) | ✓ | ✓ | 16.4+ (older: main thread) |
| WebP output | ✓ | ✓ | 16+ (older: JPEG fallback) |
| AVIF input | ✓ | 93+ | 16.4+ |
| AVIF output | ✗ (no browser can encode AVIF from a canvas) | ✗ | ✗ |
| Pick folder (`webkitdirectory`) / drop folders | ✓ | ✓ | ✓ |
| Save to folder (File System Access) | ✓ | ✗ (ZIP) | ✗ (ZIP) |

Other browser limitations:
- **Colour profiles.** Browsers convert images to sRGB when decoding, and canvas encoders don't embed ICC profiles. Wide-gamut photos (Display P3, Adobe RGB) are therefore saved as sRGB, which can shift saturated colours slightly. Kept originals are untouched.
- **Animation.** Animated WebP is decoded as its first frame only.
- **Bit depth.** 16-bit PNGs are reduced to 8 bits per channel.
- **PNG compression.** Lossless PNG output uses the browser's own PNG encoder, which may not beat an already well-optimized PNG. In that case "Keep original if smaller" keeps the original.
- **Metadata in other formats.** EXIF can only be kept for JPEG → JPEG. WebP and PNG output never contain metadata.

## Offline

- **Same service worker as the PDF editor.** Image Tools is a lazily loaded part of the same app, served by that same service worker; no second worker is registered. Its code chunk and its image worker (including UPNG and pako) are part of the Workbox precache, so the section works offline from the first time the app is *Offline ready*. It doesn't need to have been opened online before.
- **No network access.** The image code makes no network requests, and the production Content-Security-Policy (`connect-src 'self'`) would block any.
- **Tested offline.** The e2e test *"Image Tools work fully offline…"* does the following:
  - Loads the app, goes offline and reloads straight into `#/images`.
  - Compresses a nested folder and downloads the ZIP.
  - Switches to the PDF editor and edits a PDF.
  - Asserts that no request left the origin, that every request was a `GET`, and that no image was requested.
