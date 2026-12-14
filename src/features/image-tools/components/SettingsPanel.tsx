import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/select';
import { cn } from '@/utils/cn';
import { PRESETS } from '../lib/presets';
import { outputLabel } from '../lib/formats';
import type { OutputFormat, PresetId } from '../lib/types';
import { useImageStore } from '../store/image-store';

const PRESET_IDS = Object.keys(PRESETS) as Exclude<PresetId, 'custom'>[];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 border-b px-4 py-4 last:border-b-0">
      <h2 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  );
}

function DimensionInput({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex-1 space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type="number"
          min={16}
          max={32768}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const v = Math.round(Number(e.target.value));
            if (Number.isFinite(v) && v >= 1) onChange(Math.min(32768, v));
          }}
          className="pr-8"
        />
        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">px</span>
      </div>
    </div>
  );
}

export function SettingsPanel() {
  const settings = useImageStore((s) => s.settings);
  const support = useImageStore((s) => s.support);
  const locked = useImageStore((s) => s.phase !== 'idle');
  const update = useImageStore((s) => s.updateSettings);
  const selectPreset = useImageStore((s) => s.selectPreset);
  const webpUnavailable = support !== null && !support.webpEncode;
  const showBackground = settings.outputFormat === 'jpeg' || settings.outputFormat === 'original' || webpUnavailable;

  return (
    <aside
      aria-label="Compression settings"
      data-testid="image-settings"
      className="flex w-full shrink-0 flex-col border-t bg-card md:w-80 md:overflow-y-auto md:border-t-0 md:border-r"
    >
      <fieldset disabled={locked} className="min-w-0 disabled:opacity-70">
        <Section title="Preset">
          <div role="radiogroup" aria-label="Compression preset" className="grid gap-1.5">
            {PRESET_IDS.map((id) => {
              const active = settings.preset === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`preset-${id}`}
                  onClick={() => selectPreset(id)}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none',
                    active ? 'border-primary bg-primary/5' : 'border-input hover:bg-accent',
                  )}
                >
                  <div className="text-sm font-medium">
                    {PRESETS[id].label}
                    {id === 'balanced' && <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">default</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">{PRESETS[id].description}</div>
                </button>
              );
            })}
            {settings.preset === 'custom' && <p className="text-xs text-muted-foreground">Custom settings</p>}
          </div>
        </Section>

        <Section title="Output">
          <div className="space-y-1">
            <Label htmlFor="output-format">Format</Label>
            <NativeSelect
              id="output-format"
              value={settings.outputFormat}
              onChange={(e) => update({ outputFormat: e.target.value as OutputFormat })}
            >
              {(['original', 'jpeg', 'webp'] as const).map((f) => (
                <option key={f} value={f} disabled={f === 'webp' && webpUnavailable}>
                  {outputLabel(f)}
                  {f === 'webp' && webpUnavailable ? ' (not supported by this browser)' : ''}
                </option>
              ))}
            </NativeSelect>
            {settings.outputFormat === 'original' && (
              <p className="text-xs text-muted-foreground">
                AVIF images are saved as {webpUnavailable ? 'JPEG' : 'WebP'}: browsers can't encode AVIF.
              </p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="quality">Quality</Label>
              <span className="text-xs tabular-nums" data-testid="quality-value">
                {Math.round(settings.quality * 100)}
              </span>
            </div>
            <input
              id="quality"
              type="range"
              min={10}
              max={100}
              step={1}
              value={Math.round(settings.quality * 100)}
              onChange={(e) => update({ quality: Number(e.target.value) / 100 })}
              className="w-full accent-primary"
            />
            <p className="text-xs text-muted-foreground">
              Lower is smaller. For PNG, 90+ is lossless; lower values reduce the colour palette.
            </p>
          </div>
        </Section>

        <Section title="Dimensions">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={settings.preserveDimensions}
              onCheckedChange={(v) => update({ preserveDimensions: v === true })}
              aria-label="Preserve original dimensions"
            />
            Preserve original dimensions
          </label>
          <div className="flex gap-2">
            <DimensionInput
              id="max-width"
              label="Max width"
              value={settings.maxWidth}
              disabled={settings.preserveDimensions}
              onChange={(v) => update({ maxWidth: v })}
            />
            <DimensionInput
              id="max-height"
              label="Max height"
              value={settings.maxHeight}
              disabled={settings.preserveDimensions}
              onChange={(v) => update({ maxHeight: v })}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Larger images are scaled down to fit, keeping their aspect ratio. Images are never enlarged.
          </p>
        </Section>

        <Section title="Options">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={settings.stripMetadata}
              onCheckedChange={(v) => update({ stripMetadata: v === true })}
              aria-label="Remove EXIF metadata"
            />
            <span>
              Remove EXIF metadata
              <span className="block text-xs text-muted-foreground">
                Camera details, GPS location, dates. Kept only for JPEG output when off.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={settings.keepOriginalIfLarger}
              onCheckedChange={(v) => update({ keepOriginalIfLarger: v === true })}
              aria-label="Keep original if smaller"
            />
            <span>
              Keep original if it's already smaller
              <span className="block text-xs text-muted-foreground">Avoids making optimized images bigger.</span>
            </span>
          </label>
          {showBackground && (
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="jpeg-background">JPEG background for transparency</Label>
              <input
                id="jpeg-background"
                type="color"
                value={settings.jpegBackground}
                onChange={(e) => update({ jpegBackground: e.target.value })}
                className="h-8 w-12 cursor-pointer rounded border border-input bg-card p-0.5"
              />
            </div>
          )}
        </Section>
      </fieldset>
      {locked && <p className="px-4 pb-4 text-xs text-muted-foreground">Settings are locked while a batch is running.</p>}
    </aside>
  );
}
