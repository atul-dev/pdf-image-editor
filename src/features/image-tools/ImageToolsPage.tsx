import { useEffect, useRef, useState } from 'react';
import { CloudOff, FolderUp, ImagePlus, ShieldCheck, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToastStore } from '@/store/toast-store';
import { collectFromDataTransfer, type CollectResult } from './lib/file-collector';
import { detectImageSupport } from './lib/capabilities';
import { useImageStore } from './store/image-store';
import { SettingsPanel } from './components/SettingsPanel';
import { BatchDashboard } from './components/BatchDashboard';
import { ImageList } from './components/ImageList';
import { AddImagesBar } from './components/AddImages';
import { useImagePickers } from './components/useImagePickers';

const features = [
  { icon: ShieldCheck, title: 'Stays on your device', text: 'Images are processed in your browser. Nothing is uploaded.' },
  { icon: Zap, title: 'Fast batches', text: 'Hundreds of images in parallel background workers.' },
  { icon: CloudOff, title: 'Works offline', text: 'Compress, resize and convert without an internet connection.' },
];

function EmptyImages({ pickFiles, pickFolder }: { pickFiles: () => void; pickFolder: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center overflow-auto bg-workspace p-8">
      <div className="flex w-full max-w-2xl flex-col items-center gap-8">
        <div className="flex w-full flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-input bg-card px-8 py-12 text-center shadow-sm">
          <div className="flex size-14 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ImagePlus className="size-7" />
          </div>
          <div>
            <div className="text-lg font-semibold">Compress images in bulk</div>
            <div className="mt-1 text-sm text-muted-foreground">
              Drop images or whole folders here. JPEG, PNG, WebP and AVIF are supported.
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="lg" onClick={pickFiles}>
              <ImagePlus /> Choose images
            </Button>
            <Button size="lg" variant="outline" onClick={pickFolder}>
              <FolderUp /> Choose folder
            </Button>
          </div>
        </div>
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

export function ImageToolsPage() {
  const hasEntries = useImageStore((s) => s.entries.length > 0);
  const addFiles = useImageStore((s) => s.addFiles);
  const pushToast = useToastStore((s) => s.push);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    void detectImageSupport().then((support) => useImageStore.setState({ support }));
  }, []);

  const onCollected = ({ files, skipped }: CollectResult) => {
    if (files.length > 0) addFiles(files, skipped);
    else if (skipped > 0) useImageStore.setState((s) => ({ skipped: s.skipped + skipped }));
    if (files.length === 0) {
      pushToast({ variant: 'warning', title: 'No supported images found', description: 'Choose JPEG, PNG, WebP or AVIF files.' });
    }
  };
  const { inputs, pickFiles, pickFolder } = useImagePickers(onCollected);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');

  return (
    <main
      className="relative flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="image-tools"
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void collectFromDataTransfer(e.dataTransfer).then(onCollected);
      }}
    >
      {inputs}
      <SettingsPanel />
      {/* On phones the work area comes first and the settings follow below it. */}
      <div className="order-first flex min-h-[70vh] min-w-0 flex-1 flex-col md:order-none md:min-h-0">
        {hasEntries ? (
          <>
            <AddImagesBar pickFiles={pickFiles} pickFolder={pickFolder} />
            <BatchDashboard />
            <ImageList />
          </>
        ) : (
          <EmptyImages pickFiles={pickFiles} pickFolder={pickFolder} />
        )}
      </div>
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-primary/10 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-card px-10 py-8 shadow-xl">
            <FolderUp className="size-8 text-primary" />
            <div className="text-sm font-medium">Drop images or folders</div>
            <div className="text-xs text-muted-foreground">They stay on your device</div>
          </div>
        </div>
      )}
    </main>
  );
}
