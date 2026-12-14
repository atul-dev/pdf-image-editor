import { useState } from 'react';
import { Download, Loader2, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useEditorStore } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { toast } from '@/store/toast-store';
import { describeError } from '@/lib/pdf/errors';
import { sanitizeFileName, suggestOutputName } from '@/lib/file/download';

export function ExportDialog() {
  const open = useUiStore((s) => s.exportDialogOpen);
  const setOpen = useUiStore((s) => s.setExportDialogOpen);
  const isExporting = useEditorStore((s) => s.isExporting);
  return (
    <Dialog open={open} onOpenChange={(o) => !isExporting && setOpen(o)}>
      <DialogContent>
        <ExportForm onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted each time the dialog opens, so its state starts fresh. */
function ExportForm({ onClose }: { onClose: () => void }) {
  const fileName = useEditorStore((s) => s.fileName);
  const pages = useEditorStore((s) => s.pages);
  const isExporting = useEditorStore((s) => s.isExporting);
  const exportPdf = useEditorStore((s) => s.exportPdf);
  const [name, setName] = useState(() => suggestOutputName(fileName));
  const [error, setError] = useState<string | null>(null);

  const blank = pages.filter((p) => p.kind === 'blank').length;
  const resized = pages.filter((p) => p.kind === 'source' && p.resize).length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const saved = await exportPdf(name);
      onClose();
      toast.success('PDF downloaded', `${saved} · ${pages.length} page${pages.length === 1 ? '' : 's'}`);
    } catch (err) {
      setError(describeError(err));
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Download PDF</DialogTitle>
        <DialogDescription>The edited document is generated on this device. Your original file is not changed.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="export-name">File name</Label>
        <Input id="export-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus spellCheck={false} />
        <p className="text-[11px] text-muted-foreground">Saved as “{sanitizeFileName(name)}”</p>
      </div>
      <div className="rounded-lg bg-muted px-3 py-2.5 text-xs text-muted-foreground">
        <div className="font-medium text-foreground">
          {pages.length} page{pages.length === 1 ? '' : 's'}
        </div>
        {blank > 0 && (
          <div>
            {blank} inserted blank page{blank === 1 ? '' : 's'}
          </div>
        )}
        {resized > 0 && (
          <div>
            {resized} resized page{resized === 1 ? '' : 's'}
          </div>
        )}
        <div className="mt-1.5 flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-success" /> Processed locally — nothing is uploaded.
        </div>
      </div>
      {error && (
        <div
          role="alert"
          className="flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive"
        >
          <TriangleAlert className="size-4 shrink-0" />
          {error}
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isExporting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isExporting} data-testid="confirm-download">
          {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
          {isExporting ? 'Creating PDF…' : 'Download'}
        </Button>
      </DialogFooter>
    </form>
  );
}
