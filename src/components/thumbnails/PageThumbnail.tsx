import { memo } from 'react';
import { FilePlus2, Trash2 } from 'lucide-react';
import type { PageDescriptor } from '@/types/document';
import { PageCanvas } from '@/components/common/PageCanvas';
import { Checkbox } from '@/components/ui/checkbox';
import { useEditorStore } from '@/store/editor-store';
import { getPageSize } from '@/lib/pdf/geometry';
import { cn } from '@/utils/cn';

const BOX_W = 148;
const BOX_H = 180;
/** Fixed row height (incl. spacing) used for list virtualization. */
export const THUMBNAIL_ROW_HEIGHT = 224;

interface PageThumbnailProps {
  page: PageDescriptor;
  index: number;
  total: number;
  selected: boolean;
  current: boolean;
  onSelect: (id: string, e: React.MouseEvent | React.KeyboardEvent) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onInsertAfter: (index: number) => void;
}

export const PageThumbnail = memo(function PageThumbnail({
  page,
  index,
  total,
  selected,
  current,
  onSelect,
  onToggle,
  onDelete,
  onInsertAfter,
}: PageThumbnailProps) {
  const info = useEditorStore((s) => s.sourceInfo);
  const size = getPageSize(page, info);
  const scale = Math.min(BOX_W / size.width, BOX_H / size.height);
  const cssWidth = Math.max(24, Math.round(size.width * scale));
  const badge = page.kind === 'blank' ? 'Blank' : page.resize ? 'Resized' : null;

  return (
    <li
      role="none"
      className="group relative flex flex-col items-center gap-1.5 rounded-lg px-2 pt-2 pb-1.5"
      style={{ height: THUMBNAIL_ROW_HEIGHT }}
      data-testid="page-thumbnail"
      data-page-number={index + 1}
      data-page-kind={page.kind}
      data-selected={selected}
      data-current={current}
    >
      <div
        role="option"
        aria-selected={selected}
        aria-current={current ? 'page' : undefined}
        aria-posinset={index + 1}
        aria-setsize={total}
        aria-label={`Page ${index + 1}${badge ? ` (${badge.toLowerCase()})` : ''}`}
        tabIndex={current ? 0 : -1}
        onClick={(e) => onSelect(page.id, e)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            onSelect(page.id, e);
          }
        }}
        className="group/page flex cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        style={{ width: BOX_W + 8, height: BOX_H }}
      >
        <div
          className={cn(
            'relative rounded-[3px] transition-shadow',
            'shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.12)]',
            selected && 'shadow-[0_0_0_2px_var(--primary),0_1px_3px_rgba(0,0,0,0.12)]',
            !selected && current && 'shadow-[0_0_0_2px_color-mix(in_oklab,var(--primary)_45%,transparent),0_1px_3px_rgba(0,0,0,0.12)]',
          )}
        >
          <PageCanvas page={page} cssWidth={cssWidth} variant="thumbnail" className="rounded-[3px]" />
          {selected && <div className="pointer-events-none absolute inset-0 rounded-[3px] bg-primary/8" />}
        </div>
      </div>

      <div className="absolute top-3 left-3">
        <Checkbox
          checked={selected}
          onCheckedChange={() => onToggle(page.id)}
          aria-label={`Select page ${index + 1}`}
          className={cn(
            'bg-card/95 transition-opacity',
            !selected && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
          )}
        />
      </div>
      <div className="absolute top-2.5 right-3 flex flex-col gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          title={`Delete page ${index + 1}`}
          aria-label={`Delete page ${index + 1}`}
          onClick={() => onDelete(page.id)}
          className="flex size-6 items-center justify-center rounded-md border bg-card/95 text-muted-foreground shadow-xs hover:text-destructive focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <Trash2 className="size-3.5" />
        </button>
        <button
          type="button"
          title={`Insert blank page after page ${index + 1}`}
          aria-label={`Insert blank page after page ${index + 1}`}
          onClick={() => onInsertAfter(index)}
          className="flex size-6 items-center justify-center rounded-md border bg-card/95 text-muted-foreground shadow-xs hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <FilePlus2 className="size-3.5" />
        </button>
      </div>

      <div className="flex h-5 items-center gap-1.5 text-xs">
        <span
          className={cn(
            'rounded px-1.5 font-medium tabular-nums',
            selected ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
          )}
        >
          {index + 1}
        </span>
        {badge && (
          <span className="rounded bg-muted px-1.5 text-[10px] font-medium text-muted-foreground uppercase">{badge}</span>
        )}
      </div>
    </li>
  );
});
