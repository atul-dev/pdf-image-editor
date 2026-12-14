import { lazy, Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { TopToolbar } from '@/components/toolbar/TopToolbar';
import { PagesSidebar } from '@/components/sidebar/PagesSidebar';
import { Inspector } from '@/components/sidebar/Inspector';
import { Workspace } from '@/components/editor/Workspace';
import { EmptyState } from '@/components/editor/EmptyState';
import { useEditorStore } from '@/store/editor-store';
import type { Section } from '@/hooks/useSection';

// The image module is loaded on demand (and precached by the service worker for offline use).
const ImageToolsPage = lazy(() => import('@/features/image-tools/ImageToolsPage').then((m) => ({ default: m.ImageToolsPage })));

function PdfSection({ onOpenFile }: { onOpenFile: () => void }) {
  const status = useEditorStore((s) => s.status);
  const hasDocument = useEditorStore((s) => s.renderer !== null && s.pages.length > 0);
  return (
    <main className="flex min-h-0 flex-1">
      {hasDocument && status !== 'empty' ? (
        <>
          <PagesSidebar />
          <Workspace />
          <Inspector />
        </>
      ) : (
        <EmptyState onOpenFile={onOpenFile} />
      )}
    </main>
  );
}

export function AppShell({
  onOpenFile,
  section,
  onSectionChange,
}: {
  onOpenFile: () => void;
  section: Section;
  onSectionChange: (section: Section) => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <TopToolbar onOpenFile={onOpenFile} section={section} onSectionChange={onSectionChange} />
      {section === 'pdf' ? (
        <PdfSection onOpenFile={onOpenFile} />
      ) : (
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          }
        >
          <ImageToolsPage />
        </Suspense>
      )}
    </div>
  );
}
