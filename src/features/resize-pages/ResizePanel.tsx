import { useMemo, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, Scaling, TriangleAlert } from 'lucide-react';
import type { FitMode, ResizeSpec } from '@/types/document';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Segmented } from '@/components/ui/segmented';
import { useEditorStore } from '@/store/editor-store';
import { toast } from '@/store/toast-store';
import { describeError } from '@/lib/pdf/errors';
import { wouldClip } from '@/lib/pdf/geometry';
import { PageSizeFields } from '@/features/page-size/PageSizeFields';
import { stateFromSize, usePageSizeForm } from '@/features/page-size/page-size-form';
import { getPreset } from '@/lib/pdf/page-sizes';
import { toPoints } from '@/utils/units';
import { ResizePreview } from './ResizePreview';

type Scope = 'selected' | 'all';

export function ResizePanel() {
  const pages = useEditorStore((s) => s.pages);
  const info = useEditorStore((s) => s.sourceInfo);
  const selection = useEditorStore((s) => s.selection);
  const currentPageId = useEditorStore((s) => s.currentPageId);
  const resizePages = useEditorStore((s) => s.resizePages);
  const resetPageSizes = useEditorStore((s) => s.resetPageSizes);

  const [preferredScope, setScope] = useState<Scope>('selected');
  const scope: Scope = selection.length === 0 ? 'all' : preferredScope;
  const [fit, setFit] = useState<FitMode>('fit');
  const [marginMm, setMarginMm] = useState('0');
  const form = usePageSizeForm(stateFromSize(getPreset('A4').size));

  const targetIds = useMemo(() => (scope === 'all' ? pages.map((p) => p.id) : selection), [scope, pages, selection]);
  const previewPage =
    pages.find((p) => p.id === currentPageId && targetIds.includes(p.id)) ?? pages.find((p) => targetIds.includes(p.id));
  const previewNumber = previewPage ? pages.indexOf(previewPage) + 1 : 0;

  const marginValue = Number.parseFloat(marginMm.replace(',', '.'));
  const marginError = fit === 'fit' && (!Number.isFinite(marginValue) || marginValue < 0) ? 'Margin must be 0 or more.' : null;
  const { size } = form;
  const spec = useMemo<ResizeSpec | null>(
    () =>
      size && !marginError
        ? { width: size.width, height: size.height, fit, margin: fit === 'fit' ? toPoints(marginValue, 'mm') : 0 }
        : null,
    [size, marginError, fit, marginValue],
  );

  const clipping = useMemo(() => {
    if (!spec || fit === 'fit') return 0;
    return targetIds.filter((id) => {
      const page = pages.find((p) => p.id === id);
      if (!page || page.kind === 'blank') return false;
      const src = info?.pages[page.sourceIndex];
      return src ? wouldClip(src, spec, fit) : false;
    }).length;
  }, [spec, fit, targetIds, pages, info]);

  const resizedTargets = targetIds.filter((id) => {
    const p = pages.find((x) => x.id === id);
    return p?.kind === 'source' && p.resize;
  });

  const apply = () => {
    if (!spec || targetIds.length === 0) return;
    try {
      resizePages(targetIds, spec);
      toast.success(`Resized ${targetIds.length} page${targetIds.length === 1 ? '' : 's'}`, 'Use Undo (Ctrl+Z) to revert.');
    } catch (error) {
      toast.error('Resize failed', describeError(error));
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="resize-panel">
      <div className="flex flex-col gap-1.5">
        <Label>Apply to</Label>
        <Segmented<Scope>
          aria-label="Pages to resize"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'selected', label: `Selected (${selection.length})`, disabled: selection.length === 0 },
            { value: 'all', label: `All pages (${pages.length})` },
          ]}
        />
      </div>

      <PageSizeFields form={form} idPrefix="resize" />

      <div className="flex flex-col gap-1.5">
        <Label>Content</Label>
        <Segmented<FitMode>
          aria-label="Content scaling"
          value={fit}
          onChange={setFit}
          options={[
            { value: 'fit', label: 'Scale to fit', icon: <Minimize2 className="size-3.5" /> },
            { value: 'none', label: 'Keep scale', icon: <Maximize2 className="size-3.5" /> },
          ]}
        />
        <p className="text-[11px] leading-snug text-muted-foreground">
          {fit === 'fit'
            ? 'Content is scaled proportionally to fit inside the new page and centered. Nothing is clipped.'
            : 'Content keeps its original size and is centered. Parts outside a smaller page are clipped.'}
        </p>
      </div>

      {fit === 'fit' && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="resize-margin">Margin (mm)</Label>
          <Input
            id="resize-margin"
            inputMode="decimal"
            value={marginMm}
            onChange={(e) => setMarginMm(e.target.value)}
            aria-invalid={marginError ? true : undefined}
          />
          {marginError && <p className="text-xs text-destructive">{marginError}</p>}
        </div>
      )}

      {clipping > 0 && (
        <div role="alert" className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-2.5 text-xs text-foreground">
          <TriangleAlert className="mt-px size-4 shrink-0 text-warning" />
          <span>
            Content of {clipping} page{clipping === 1 ? '' : 's'} is larger than the new size and will be clipped. Choose “Scale
            to fit” to avoid this.
          </span>
        </div>
      )}

      {previewPage && spec && <ResizePreview page={previewPage} spec={spec} pageNumber={previewNumber} />}

      <div className="flex flex-col gap-2">
        <Button onClick={apply} disabled={!spec || targetIds.length === 0} data-testid="apply-resize">
          <Scaling /> Resize {targetIds.length} page{targetIds.length === 1 ? '' : 's'}
        </Button>
        {resizedTargets.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              resetPageSizes(resizedTargets);
              toast.success('Original size restored');
            }}
          >
            <RotateCcw /> Restore original size ({resizedTargets.length})
          </Button>
        )}
      </div>
    </div>
  );
}
