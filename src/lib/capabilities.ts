/** Feature detection for the browser APIs the editor needs. */
export interface CapabilityReport {
  supported: boolean;
  missing: string[];
  serviceWorker: boolean;
}

export function checkCapabilities(): CapabilityReport {
  const missing: string[] = [];
  if (typeof Blob === 'undefined' || typeof Blob.prototype.arrayBuffer !== 'function')
    missing.push('File reading (Blob.arrayBuffer)');
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') missing.push('Object URLs');
  if (typeof Promise.withResolvers !== 'function') missing.push('Modern JavaScript (Promise.withResolvers)');
  if (typeof structuredClone !== 'function') missing.push('structuredClone');
  try {
    const canvas = document.createElement('canvas');
    if (!canvas.getContext('2d')) missing.push('Canvas 2D');
  } catch {
    missing.push('Canvas 2D');
  }
  return {
    supported: missing.length === 0,
    missing,
    serviceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  };
}
