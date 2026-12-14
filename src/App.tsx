import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, TriangleAlert } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Toaster } from '@/components/common/Toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ExportDialog } from '@/components/dialogs/ExportDialog';
import { DeleteConfirmDialog } from '@/features/delete-pages/DeleteConfirmDialog';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useOpenFile } from '@/hooks/useOpenFile';
import { checkCapabilities } from '@/lib/capabilities';
import { useEditorStore, selectIsDirty } from '@/store/editor-store';
import { useSection } from '@/hooks/useSection';
import { useImageStore } from '@/features/image-tools/store/image-store';

function UnsupportedBrowser({ missing }: { missing: string[] }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="max-w-md rounded-xl border bg-card p-6 shadow-sm">
        <TriangleAlert className="mb-3 size-6 text-warning" />
        <h1 className="text-lg font-semibold">Your browser is not supported</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The editor needs features this browser does not provide. Please use a current version of Chrome, Edge, Firefox or
          Safari.
        </p>
        <ul className="mt-3 list-disc pl-5 text-sm text-muted-foreground">
          {missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function App() {
  const capabilities = useMemo(() => checkCapabilities(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const openFile = useOpenFile();
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const [section, setSection] = useSection();
  const isPdf = section === 'pdf';
  const openFilePicker = useCallback(() => {
    setSection('pdf');
    inputRef.current?.click();
  }, [setSection]);
  useKeyboardShortcuts(openFilePicker, isPdf);

  // Warn before closing the tab with unsaved edits or compressed images that would be lost.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const images = useImageStore.getState();
      const imageWork = images.phase !== 'idle' || images.entries.some((entry) => entry.result);
      if (selectIsDirty(useEditorStore.getState()) || imageWork) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Files opened through the OS "Open with" integration of the installed app.
  useEffect(() => {
    const launchQueue = (
      window as Window & { launchQueue?: { setConsumer(cb: (p: { files: FileSystemFileHandle[] }) => void): void } }
    ).launchQueue;
    launchQueue?.setConsumer(async ({ files }) => {
      const handle = files[0];
      if (!handle) return;
      setSection('pdf');
      await openFile(await handle.getFile());
    });
  }, [openFile, setSection]);

  if (!capabilities.supported) return <UnsupportedBrowser missing={capabilities.missing} />;

  // Drag & drop of PDFs applies to the PDF section only; Image Tools handles its own drops.
  const hasFiles = (e: React.DragEvent) => isPdf && Array.from(e.dataTransfer.types).includes('Files');

  return (
    <TooltipProvider delayDuration={400}>
      <div
        className="relative h-full"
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
          const file = e.dataTransfer.files[0];
          if (file) void openFile(file);
        }}
      >
        <AppShell onOpenFile={openFilePicker} section={section} onSectionChange={setSection} />
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          data-testid="file-input"
          aria-label="Open PDF file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void openFile(file);
          }}
        />
        {dragging && (
          <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-primary/10 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-card px-10 py-8 shadow-xl">
              <FileUp className="size-8 text-primary" />
              <div className="text-sm font-medium">Drop the PDF to open it</div>
              <div className="text-xs text-muted-foreground">It stays on your device</div>
            </div>
          </div>
        )}
        <DeleteConfirmDialog />
        <ExportDialog />
        <Toaster />
      </div>
    </TooltipProvider>
  );
}
