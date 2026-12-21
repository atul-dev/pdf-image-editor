import { Download, FileText, FolderOpen, Image, Loader2, Redo2, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tooltip } from '@/components/ui/tooltip';
import { useEditorStore, selectCanRedo, selectCanUndo, selectIsDirty } from '@/store/editor-store';
import { useUiStore } from '@/store/ui-store';
import { formatBytes } from '@/lib/file/download';
import { OfflineIndicator } from './OfflineIndicator';
import { cn } from '@/utils/cn';
import type { Section } from '@/hooks/useSection';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

function SectionTabs({ section, onChange }: { section: Section; onChange: (s: Section) => void }) {
  const tabs = [
    { id: 'pdf' as const, label: 'PDF Tools', icon: FileText },
    { id: 'images' as const, label: 'Image Tools', icon: Image },
  ];
  return (
    <nav aria-label="Tools" className="flex shrink-0 gap-0.5 rounded-lg border border-input bg-muted p-1">
      {tabs.map(({ id, label, icon: Icon }) => (
        <a
          key={id}
          href={`#/${id}`}
          aria-current={section === id ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            onChange(id);
          }}
          className={cn(
            'flex h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors sm:px-4',
            'focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none',
            section === id
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-card hover:text-foreground',
          )}
        >
          <Icon className="size-4" />
          <span className="hidden lg:inline">{label}</span>
          <span className="lg:hidden">{id === 'pdf' ? 'PDF' : 'Images'}</span>
        </a>
      ))}
    </nav>
  );
}

export function TopToolbar({
  onOpenFile,
  section = 'pdf',
  onSectionChange = () => {},
}: {
  onOpenFile: () => void;
  section?: Section;
  onSectionChange?: (section: Section) => void;
}) {
  const status = useEditorStore((s) => s.status);
  const fileName = useEditorStore((s) => s.fileName);
  const fileSize = useEditorStore((s) => s.fileSize);
  const pageCount = useEditorStore((s) => s.pages.length);
  const canUndo = useEditorStore(selectCanUndo);
  const canRedo = useEditorStore(selectCanRedo);
  const dirty = useEditorStore(selectIsDirty);
  const undoLabel = useEditorStore((s) => s.past[s.past.length - 1]?.label);
  const redoLabel = useEditorStore((s) => s.future[s.future.length - 1]?.label);
  const isExporting = useEditorStore((s) => s.isExporting);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const closeDocument = useEditorStore((s) => s.closeDocument);
  const openExport = useUiStore((s) => s.setExportDialogOpen);
  const ready = status === 'ready';

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-3 shadow-[0_1px_0_rgba(0,0,0,0.02)]">
      <div className="flex items-center gap-2 pr-1">
        <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <FileText className="size-4" />
        </div>
        <span className="hidden text-sm font-semibold tracking-tight 2xl:inline">Offline PDF &amp; Image Editor</span>
      </div>
      <SectionTabs section={section} onChange={onSectionChange} />
      <Separator orientation="vertical" />
      {section === 'pdf' ? (
        <>
          <Tooltip content={`Open a PDF from this device (${MOD}O)`}>
            <Button variant="outline" size="sm" onClick={onOpenFile} disabled={status === 'loading'}>
              {status === 'loading' ? <Loader2 className="animate-spin" /> : <FolderOpen />}
              <span className="sr-only lg:not-sr-only">Open PDF</span>
            </Button>
          </Tooltip>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            {ready && fileName && (
              <>
                <div className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-sm font-medium" title={fileName} data-testid="document-name">
                    {fileName}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {pageCount} page{pageCount === 1 ? '' : 's'} · original {formatBytes(fileSize)}
                    {dirty && <span className="ml-1.5 font-medium text-primary">· Edited</span>}
                  </span>
                </div>
                <Tooltip content="Close document">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Close document"
                    onClick={() => {
                      if (dirty && !window.confirm('Close this document and discard your unsaved changes?')) return;
                      void closeDocument();
                    }}
                  >
                    <X />
                  </Button>
                </Tooltip>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Tooltip content={canUndo ? `Undo ${undoLabel} (${MOD}Z)` : 'Nothing to undo'}>
              <span>
                <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!ready || !canUndo} onClick={undo}>
                  <Undo2 />
                </Button>
              </span>
            </Tooltip>
            <Tooltip content={canRedo ? `Redo ${redoLabel} (${MOD}Shift+Z)` : 'Nothing to redo'}>
              <span>
                <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!ready || !canRedo} onClick={redo}>
                  <Redo2 />
                </Button>
              </span>
            </Tooltip>
          </div>
          <Tooltip content={`Download the edited PDF (${MOD}S)`}>
            <span>
              <Button size="sm" onClick={() => openExport(true)} disabled={!ready || isExporting}>
                {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
                <span className="sr-only lg:not-sr-only">Download PDF</span>
              </Button>
            </span>
          </Tooltip>
        </>
      ) : (
        <div className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          Batch compress, resize and convert images — privately, on this device
        </div>
      )}
      <Separator orientation="vertical" />
      <OfflineIndicator />
    </header>
  );
}
