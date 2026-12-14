import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useEditorStore } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { performDelete } from './useRequestDelete';

function summarize(numbers: number[]): string {
  const ranges: string[] = [];
  let start = numbers[0]!;
  let prev = start;
  for (const n of [...numbers.slice(1), Number.NaN]) {
    if (n === prev + 1) {
      prev = n;
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = n;
    prev = n;
  }
  return ranges.join(', ');
}

export function DeleteConfirmDialog() {
  const pending = useUiStore((s) => s.pendingDelete);
  const setPending = useUiStore((s) => s.setPendingDelete);
  const pages = useEditorStore((s) => s.pages);
  const numbers = (pending ?? [])
    .map((id) => pages.findIndex((p) => p.id === id) + 1)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {numbers.length} pages?</DialogTitle>
          <DialogDescription>
            Pages {numbers.length > 0 ? summarize(numbers) : ''} will be removed. {pages.length - numbers.length} page
            {pages.length - numbers.length === 1 ? '' : 's'} will remain. You can undo this.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPending(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            autoFocus
            onClick={() => {
              if (pending) performDelete(pending);
              setPending(null);
            }}
          >
            <Trash2 /> Delete pages
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
