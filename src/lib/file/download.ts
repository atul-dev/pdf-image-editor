/** Local file helpers. Downloads are created from in-memory Blobs via object URLs. */

const INVALID_FILENAME_CHARS = /[<>:"/\\|?*]/g;

function stripControlChars(value: string): string {
  return Array.from(value)
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)
    .join('');
}

export function sanitizeFileName(name: string, fallback = 'document.pdf'): string {
  let clean = stripControlChars(name).replace(INVALID_FILENAME_CHARS, '_').trim();
  clean = clean.replace(/^\.+/, '').replace(/\s+/g, ' ');
  if (!clean || /^\.?pdf$/i.test(clean)) clean = fallback;
  if (!/\.pdf$/i.test(clean)) clean = `${clean}.pdf`;
  if (clean.length > 200) clean = `${clean.slice(0, 196)}.pdf`;
  return clean;
}

export function suggestOutputName(originalName: string | null): string {
  const base = (originalName ?? 'document.pdf').replace(/\.pdf$/i, '');
  return sanitizeFileName(`${base}-edited.pdf`);
}

/** Triggers a browser download. The object URL is revoked shortly afterwards. */
export function downloadBytes(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    // Revoking synchronously can abort the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}
