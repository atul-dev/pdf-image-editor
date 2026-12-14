import { RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Segmented } from '@/components/ui/segmented';
import { PAGE_PRESETS, type Orientation, type PageSizeChoice } from '@/lib/pdf/page-sizes';
import type { Unit } from '@/utils/units';
import type { PageSizeForm } from './page-size-form';

export function PageSizeFields({ form, idPrefix }: { form: PageSizeForm; idPrefix: string }) {
  const id = (name: string) => `${idPrefix}-${name}`;
  const { state } = form;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id('preset')}>Page size</Label>
        <NativeSelect id={id('preset')} value={state.choice} onChange={(e) => form.setChoice(e.target.value as PageSizeChoice)}>
          {PAGE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label} ({p.description})
            </option>
          ))}
          <option value="custom">Custom size</option>
        </NativeSelect>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Orientation</Label>
        <Segmented<Orientation>
          aria-label="Orientation"
          value={state.orientation}
          onChange={form.setOrientation}
          options={[
            { value: 'portrait', label: 'Portrait', icon: <RectangleVertical className="size-3.5" /> },
            { value: 'landscape', label: 'Landscape', icon: <RectangleHorizontal className="size-3.5" /> },
          ]}
        />
      </div>

      <div className="grid grid-cols-[1fr_1fr_4.5rem] items-end gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id('width')}>Width</Label>
          <Input
            id={id('width')}
            inputMode="decimal"
            value={state.width}
            aria-invalid={form.error ? true : undefined}
            onChange={(e) => form.setDimension('width', e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id('height')}>Height</Label>
          <Input
            id={id('height')}
            inputMode="decimal"
            value={state.height}
            aria-invalid={form.error ? true : undefined}
            onChange={(e) => form.setDimension('height', e.target.value)}
          />
        </div>
        <NativeSelect aria-label="Unit" value={state.unit} onChange={(e) => form.setUnit(e.target.value as Unit)}>
          <option value="mm">mm</option>
          <option value="in">in</option>
          <option value="pt">pt</option>
        </NativeSelect>
      </div>
      {form.error && (
        <p role="alert" className="text-xs text-destructive">
          {form.error}
        </p>
      )}
    </div>
  );
}
