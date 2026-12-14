import { useCallback, useEffect, useRef } from 'react';
import { THUMBNAIL_ROW_HEIGHT } from '@/components/thumbnails/PageThumbnail';
import { useVirtualList } from '@/hooks/useVirtualList';
import { CheckSquare, FilePlus2, Layers, SquareDashed, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip } from '@/components/ui/tooltip';
import { PageThumbnail } from '@/components/thumbnails/PageThumbnail';
import { useEditorStore } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { toast } from '@/store/toast-store';
import { useRequestDelete } from '@/features/delete-pages/useRequestDelete';
import { describeError } from '@/lib/pdf/errors';
import { getPageSize } from '@/lib/pdf/geometry';

export function PagesSidebar() {
  const pages = useEditorStore((s) => s.pages);
  const selection = useEditorStore((s) => s.selection);
  const currentPageId = useEditorStore((s) => s.currentPageId);
  const selectAll = useEditorStore((s) => s.selectAll);
  const clearSelection = useEditorStore((s) => s.clearSelection);
  const requestDelete = useRequestDelete();
  const listRef = useRef<HTMLDivElement>(null);
  const selectedSet = new Set(selection);
  const { start, end, paddingTop, paddingBottom, scrollToIndex } = useVirtualList(listRef, pages.length, THUMBNAIL_ROW_HEIGHT);

  const onSelect = useCallback((id: string, e: React.MouseEvent | React.KeyboardEvent) => {
    useEditorStore.getState().selectPage(id, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
  }, []);
  const onToggle = useCallback((id: string) => useEditorStore.getState().selectPage(id, { toggle: true }), []);
  const onDelete = useCallback((id: string) => requestDelete([id]), [requestDelete]);
  const onInsertAfter = useCallback((index: number) => {
    const s = useEditorStore.getState();
    const ref = s.pages[index];
    if (!ref) return;
    try {
      const size = getPageSize(ref, s.sourceInfo);
      s.addBlankPages({ position: { type: 'after', index }, count: 1, width: size.width, height: size.height });
      toast.success(`Blank page inserted after page ${index + 1}`);
    } catch (error) {
      toast.error('Could not add page', describeError(error));
    }
  }, []);

  // Keep the current page visible in the list.
  const currentIndex = pages.findIndex((p) => p.id === currentPageId);
  useEffect(() => scrollToIndex(currentIndex), [currentIndex, scrollToIndex]);

  const allSelected = selection.length === pages.length && pages.length > 0;

  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-r bg-card" aria-label="Pages">
      <Tabs defaultValue="pages" className="flex min-h-0 flex-1 flex-col">
        <div className="border-b p-2">
          <TabsList>
            <TabsTrigger value="pages">
              <Layers /> Pages
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="pages" className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-col gap-2 border-b px-3 py-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium" data-testid="page-count">
                {pages.length} page{pages.length === 1 ? '' : 's'}
              </span>
              <span className="text-muted-foreground" data-testid="selection-count">
                {selection.length > 0 ? `${selection.length} selected` : 'None selected'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="xs" className="flex-1" onClick={selectAll} disabled={allSelected}>
                <CheckSquare /> Select all
              </Button>
              <Button variant="outline" size="xs" className="flex-1" onClick={clearSelection} disabled={selection.length === 0}>
                <SquareDashed /> Deselect
              </Button>
            </div>
            <Tooltip
              content={
                selection.length >= pages.length && pages.length > 0
                  ? 'At least one page must remain'
                  : 'Delete selected pages (Del)'
              }
            >
              <span>
                <Button
                  variant="outline"
                  size="xs"
                  className="w-full hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
                  disabled={selection.length === 0}
                  onClick={() => requestDelete(selection)}
                >
                  <Trash2 /> Delete {selection.length > 0 ? selection.length : ''} selected
                </Button>
              </span>
            </Tooltip>
            <Button variant="outline" size="xs" className="w-full" onClick={() => useUiStore.getState().setInspectorTab('add')}>
              <FilePlus2 /> Add blank pages…
            </Button>
          </div>
          <div
            ref={listRef}
            role="listbox"
            aria-multiselectable="true"
            aria-label="Page thumbnails"
            className="min-h-0 flex-1 overflow-y-auto px-2"
            data-testid="thumbnail-list"
          >
            {/* Spacers live on an inner element: padding on the scroll container itself would stretch it. */}
            <ul role="none" style={{ paddingTop: paddingTop + 8, paddingBottom: paddingBottom + 8 }}>
              {pages.slice(start, end).map((page, i) => (
                <PageThumbnail
                  key={page.id}
                  page={page}
                  index={start + i}
                  total={pages.length}
                  selected={selectedSet.has(page.id)}
                  current={page.id === currentPageId}
                  onSelect={onSelect}
                  onToggle={onToggle}
                  onDelete={onDelete}
                  onInsertAfter={onInsertAfter}
                />
              ))}
            </ul>
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
