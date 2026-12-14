import { useState } from 'react';
import { Copy, FilePlus2 } from 'lucide-react';
import type { InsertPosition } from '@/types/document';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { useEditorStore, selectCurrentIndex } from '@/store/editor-store';
import { toast } from '@/store/toast-store';
import { describeError } from '@/lib/pdf/errors';
import { getPageSize } from '@/lib/pdf/geometry';
import { describePageSize, getPreset } from '@/lib/pdf/page-sizes';
import { MAX_BLANK_PAGES_PER_INSERT } from '@/lib/pdf/pdf-editor';
import { PageSizeFields } from '@/features/page-size/PageSizeFields';
import { stateFromSize, usePageSizeForm } from '@/features/page-size/page-size-form';

type PositionChoice = 'start' | 'before-current' | 'after-current' | 'end' | 'after-page';

export function AddPagesPanel() {
  const pages = useEditorStore((s) => s.pages);
  const info = useEditorStore((s) => s.sourceInfo);
  const currentIndex = useEditorStore(selectCurrentIndex);
  const addBlankPages = useEditorStore((s) => s.addBlankPages);

  const [position, setPosition] = useState<PositionChoice>('after-current');
  const [afterPage, setAfterPage] = useState('1');
  const [count, setCount] = useState('1');
  const form = usePageSizeForm(stateFromSize(getPreset('A4').size));

  const countValue = Number(count);
  const countError =
    !Number.isInteger(countValue) || countValue < 1 || countValue > MAX_BLANK_PAGES_PER_INSERT
      ? `Enter a whole number from 1 to ${MAX_BLANK_PAGES_PER_INSERT}.`
      : null;
  const afterValue = Number(afterPage);
  const afterError =
    position === 'after-page' && (!Number.isInteger(afterValue) || afterValue < 0 || afterValue > pages.length)
      ? `Enter a page number from 0 (beginning) to ${pages.length}.`
      : null;

  const current = currentIndex + 1;
  const resolve = (): InsertPosition => {
    switch (position) {
      case 'start':
        return { type: 'start' };
      case 'end':
        return { type: 'end' };
      case 'before-current':
        return { type: 'before', index: currentIndex };
      case 'after-current':
        return { type: 'after', index: currentIndex };
      case 'after-page':
        return afterValue === 0 ? { type: 'start' } : { type: 'after', index: afterValue - 1 };
    }
  };

  const describe = (): string => {
    switch (position) {
      case 'start':
        return 'at the beginning';
      case 'end':
        return 'at the end';
      case 'before-current':
        return `before page ${current}`;
      case 'after-current':
        return `after page ${current}`;
      case 'after-page':
        return afterValue === 0 ? 'at the beginning' : `after page ${afterValue}`;
    }
  };

  const canApply = form.size && !countError && !afterError;

  const apply = () => {
    if (!form.size || countError || afterError) return;
    try {
      const ids = addBlankPages({ position: resolve(), count: countValue, width: form.size.width, height: form.size.height });
      toast.success(`Added ${ids.length} blank page${ids.length === 1 ? '' : 's'} ${describe()}`, 'The new pages are selected.');
    } catch (error) {
      toast.error('Could not add pages', describeError(error));
    }
  };

  const matchCurrent = () => {
    const page = pages[currentIndex];
    if (page) form.reset(stateFromSize(getPageSize(page, info), form.state.unit));
  };

  return (
    <div className="flex flex-col gap-4" data-testid="add-pages-panel">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="add-position">Insert position</Label>
        <NativeSelect id="add-position" value={position} onChange={(e) => setPosition(e.target.value as PositionChoice)}>
          <option value="start">At the beginning</option>
          <option value="before-current">Before current page ({current})</option>
          <option value="after-current">After current page ({current})</option>
          <option value="end">At the end</option>
          <option value="after-page">After page number…</option>
        </NativeSelect>
        {position === 'after-page' && (
          <>
            <Input
              aria-label="After page number"
              inputMode="numeric"
              value={afterPage}
              onChange={(e) => setAfterPage(e.target.value)}
              aria-invalid={afterError ? true : undefined}
            />
            {afterError && <p className="text-xs text-destructive">{afterError}</p>}
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="add-count">Number of pages</Label>
        <Input
          id="add-count"
          inputMode="numeric"
          value={count}
          onChange={(e) => setCount(e.target.value)}
          aria-invalid={countError ? true : undefined}
        />
        {countError && <p className="text-xs text-destructive">{countError}</p>}
      </div>

      <PageSizeFields form={form} idPrefix="add" />

      <Button variant="ghost" size="xs" className="self-start text-muted-foreground" onClick={matchCurrent}>
        <Copy /> Match current page size
      </Button>

      {canApply && form.size && (
        <p className="rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground" data-testid="add-summary">
          Inserts {countValue} blank {describePageSize(form.size)} page{countValue === 1 ? '' : 's'} {describe()}.
        </p>
      )}

      <Button onClick={apply} disabled={!canApply} data-testid="apply-add">
        <FilePlus2 /> Add {countError ? '' : countValue} blank page{countValue === 1 ? '' : 's'}
      </Button>
    </div>
  );
}
