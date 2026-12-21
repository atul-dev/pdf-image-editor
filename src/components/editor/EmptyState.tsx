import { ArrowRight, CloudOff, FileUp, Image, Loader2, Lock, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useEditorStore } from '@/store/editor-store';

const features = [
  { icon: ShieldCheck, title: 'Private by design', text: 'Files never leave your device. No uploads, no accounts, no tracking.' },
  { icon: CloudOff, title: 'Works offline', text: 'After the first visit the app is cached and runs without internet.' },
  { icon: Lock, title: 'Your original is safe', text: 'Edits are applied to a copy. Download the result when you are done.' },
];

export function EmptyState({ onOpenFile }: { onOpenFile: () => void }) {
  const status = useEditorStore((s) => s.status);
  const loadError = useEditorStore((s) => s.loadError);
  const loading = status === 'loading';

  return (
    <div className="flex flex-1 items-center justify-center overflow-auto bg-workspace p-8">
      <div className="flex w-full max-w-2xl flex-col items-center gap-8">
        <button
          type="button"
          onClick={onOpenFile}
          disabled={loading}
          className="group flex w-full flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-input bg-card px-8 py-14 text-center shadow-sm transition hover:border-primary/50 hover:bg-primary/[0.02] focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none disabled:cursor-wait"
        >
          <div className="flex size-14 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {loading ? <Loader2 className="size-7 animate-spin" /> : <FileUp className="size-7" />}
          </div>
          <div>
            <div className="text-lg font-semibold">{loading ? 'Opening PDF…' : 'Open a PDF to start editing'}</div>
            <div className="mt-1 text-sm text-muted-foreground">
              {loading ? 'Reading the document on your device.' : 'Drop a file here, or click to choose one from your device.'}
            </div>
          </div>
          {!loading && (
            <Button asChild size="lg">
              <span>Choose PDF</span>
            </Button>
          )}
        </button>

        {loadError && !loading && (
          <div
            role="alert"
            data-testid="load-error"
            className="flex w-full gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-medium">Could not open the PDF</div>
              <div className="text-destructive/90">{loadError}</div>
            </div>
          </div>
        )}

        <a
          href="#/images"
          data-testid="open-image-tools"
          className="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/50 hover:bg-primary/[0.02] focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Image className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Working with photos? Go to Image Tools</div>
            <div className="text-xs text-muted-foreground">
              Compress, resize and convert JPG, PNG, WebP and AVIF images in bulk — also offline.
            </div>
          </div>
          <ArrowRight className="size-4 text-muted-foreground" />
        </a>

        <div className="grid w-full gap-3 sm:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border bg-card/70 p-4">
              <Icon className="mb-2 size-4 text-primary" />
              <div className="text-sm font-medium">{title}</div>
              <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{text}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
