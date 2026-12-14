import { TopToolbar } from '@/components/toolbar/TopToolbar';
import { PagesSidebar } from '@/components/sidebar/PagesSidebar';
import { Inspector } from '@/components/sidebar/Inspector';
import { Workspace } from '@/components/editor/Workspace';
import { EmptyState } from '@/components/editor/EmptyState';
import { useEditorStore } from '@/store/editor-store';

export function AppShell({ onOpenFile }: { onOpenFile: () => void }) {
  const status = useEditorStore((s) => s.status);
  const hasDocument = useEditorStore((s) => s.renderer !== null && s.pages.length > 0);

  return (
    <div className="flex h-full flex-col">
      <TopToolbar onOpenFile={onOpenFile} />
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
    </div>
  );
}
