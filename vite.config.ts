import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

/**
 * Strict Content-Security-Policy for production builds. It enforces the
 * privacy guarantees at the browser level: scripts, workers, fonts and network
 * connections are limited to the app's own origin, so document contents can't
 * be sent anywhere even by a bug or a compromised dependency.
 * (Only injected in builds: the Vite dev server needs inline scripts and websockets.)
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-src 'none'",
  "manifest-src 'self'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'offline-pdf-editor:csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  // Relative base: the build works at a domain root and under a sub-path
  // (e.g. GitHub Pages project sites at https://<user>.github.io/<repo>/).
  base: './',
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
  },
  plugins: [
    react(),
    tailwindcss(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.png', 'pdfjs/**/*'],
      manifest: {
        name: 'Offline PDF & Image Editor',
        short_name: 'PDF & Images',
        description:
          'Edit PDFs and batch-compress images privately in your browser. Works fully offline.',
        theme_color: '#1f2937',
        background_color: '#f4f4f5',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        file_handlers: [{ action: '.', accept: { 'application/pdf': ['.pdf'] } }],
        shortcuts: [
          { name: 'PDF Tools', url: './#/pdf' },
          { name: 'Image Tools', url: './#/images' },
        ],
      },
      workbox: {
        // Precache the complete application: shell, JS bundles (incl. the
        // PDF.js worker and our own PDF worker), CSS, icons and all PDF.js
        // runtime data (CMaps, standard fonts, ICC profiles, WASM decoders), and the
        // lazily loaded Image Tools chunk with its image worker.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2,bcmap,pfb,ttf,icc,wasm}'],
        globIgnores: ['**/quickjs*'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Nothing is cached at runtime: user PDFs and images are never fetched or stored.
        runtimeCaching: [],
        // Take control of the open tab on first install. Updates still wait for the
        // user to accept them (registerType: 'prompt'), so no page is swapped mid-edit.
        clientsClaim: true,
      },
      devOptions: { enabled: false },
    }),
  ],
});
