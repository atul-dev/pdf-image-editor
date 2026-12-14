import { ArrowRight } from 'lucide-react';
import type { PageDescriptor, ResizeSpec } from '@/types/document';
import { PageCanvas } from '@/components/common/PageCanvas';
import { useEditorStore } from '@/store/editor-store';
import { getPageSize } from '@/lib/pdf/geometry';
import { formatSize } from '@/utils/units';

const BOX = 104;

function fitWidth(width: number, height: number): number {
  return Math.max(12, Math.round(width * Math.min(BOX / width, BOX / height)));
}

/** Side-by-side before/after preview rendered with the exporter's placement math. */
export function ResizePreview({ page, spec, pageNumber }: { page: PageDescriptor; spec: ResizeSpec; pageNumber: number }) {
  const info = useEditorStore((s) => s.sourceInfo);
  const before = getPageSize(page, info);
  const resized: PageDescriptor =
    page.kind === 'blank' ? { ...page, width: spec.width, height: spec.height } : { ...page, resize: spec };
  // Shared scale so the relative size difference is visible.
  const scale = Math.min(BOX / Math.max(before.width, spec.width), BOX / Math.max(before.height, spec.height));
  const beforeW = Math.round(before.width * scale);
  const afterW = Math.round(spec.width * scale);

  return (
    <div className="rounded-lg border bg-workspace/60 p-3" data-testid="resize-preview">
      <div className="mb-2 text-xs font-medium text-muted-foreground">Preview · page {pageNumber}</div>
      <div className="flex items-center justify-around gap-2">
        <figure className="flex flex-col items-center gap-1.5">
          <div className="flex items-center justify-center" style={{ height: BOX }}>
            <div className="shadow-[0_0_0_1px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.1)]">
              <PageCanvas page={page} cssWidth={beforeW || fitWidth(before.width, before.height)} variant="full" />
            </div>
          </div>
          <figcaption className="text-[10px] text-muted-foreground tabular-nums">{formatSize(before, 'mm')}</figcaption>
        </figure>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        <figure className="flex flex-col items-center gap-1.5">
          <div className="flex items-center justify-center" style={{ height: BOX }}>
            <div className="shadow-[0_0_0_1px_var(--primary),0_1px_2px_rgba(0,0,0,0.1)]">
              <PageCanvas page={resized} cssWidth={afterW || fitWidth(spec.width, spec.height)} variant="full" />
            </div>
          </div>
          <figcaption className="text-[10px] font-medium text-foreground tabular-nums">{formatSize(spec, 'mm')}</figcaption>
        </figure>
      </div>
    </div>
  );
}
