import type { CompressionSettings, PresetId } from './types';

/**
 * Compression presets. To change compression strength, edit the numbers here:
 * `quality` feeds the JPEG/WebP encoders (0–1) and selects the PNG palette
 * size (see `pngColorsForQuality`); `maxWidth`/`maxHeight` cap the longest
 * edges (images are only ever shrunk, never enlarged).
 */
export const PRESETS: Record<
  Exclude<PresetId, 'custom'>,
  {
    label: string;
    description: string;
    settings: Pick<CompressionSettings, 'quality' | 'preserveDimensions' | 'maxWidth' | 'maxHeight'>;
  }
> = {
  balanced: {
    label: 'Balanced',
    description: 'Good quality with a large size reduction. Caps at 4K.',
    settings: { quality: 0.8, preserveDimensions: false, maxWidth: 3840, maxHeight: 3840 },
  },
  high: {
    label: 'High quality',
    description: 'Prioritizes visual quality. Keeps original dimensions.',
    settings: { quality: 0.92, preserveDimensions: true, maxWidth: 3840, maxHeight: 3840 },
  },
  max: {
    label: 'Maximum compression',
    description: 'Smallest files; some quality loss. Caps at 1920 px.',
    settings: { quality: 0.6, preserveDimensions: false, maxWidth: 1920, maxHeight: 1920 },
  },
};

export const DEFAULT_SETTINGS: CompressionSettings = {
  preset: 'balanced',
  outputFormat: 'original',
  ...PRESETS.balanced.settings,
  stripMetadata: true,
  jpegBackground: '#ffffff',
  keepOriginalIfLarger: true,
};

export function applyPreset(settings: CompressionSettings, preset: Exclude<PresetId, 'custom'>): CompressionSettings {
  return { ...settings, ...PRESETS[preset].settings, preset };
}

/**
 * PNG has no quality parameter: lossless above 0.9, otherwise colour
 * quantization (fewer colours = smaller, more banding).
 * Returns 0 for lossless.
 */
export function pngColorsForQuality(quality: number): number {
  if (quality >= 0.9) return 0;
  if (quality >= 0.7) return 256;
  if (quality >= 0.5) return 128;
  return 64;
}

/** Fits (w, h) inside the limits, preserving aspect ratio. Never enlarges. */
export function targetDimensions(
  width: number,
  height: number,
  s: Pick<CompressionSettings, 'preserveDimensions' | 'maxWidth' | 'maxHeight'>,
): { width: number; height: number } {
  if (s.preserveDimensions) return { width, height };
  const scale = Math.min(1, s.maxWidth / width, s.maxHeight / height);
  if (!(scale < 1)) return { width, height };
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
