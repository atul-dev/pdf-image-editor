// Copies the PDF.js runtime data (CMaps, standard fonts, ICC profiles, WASM
// decoders) from node_modules into public/pdfjs so they are served from the
// application's own origin and precached by the service worker. Nothing is
// ever loaded from a CDN at runtime.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'));
const target = join(root, 'public', 'pdfjs');

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  const src = join(pdfjsRoot, dir);
  if (!existsSync(src)) continue;
  cpSync(src, join(target, dir), {
    recursive: true,
    // The scripting sandbox (QuickJS) is never enabled, so don't ship it.
    filter: (file) => !/quickjs/i.test(file),
  });
}
console.log(`[pdfjs-assets] copied PDF.js runtime data to ${target}`);
