import { FilePlus2, Info, Scaling } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUiStore, type InspectorTab } from '@/store/ui-store';
import { useEditorStore } from '@/store/editor-store';
import { ResizePanel } from '@/features/resize-pages/ResizePanel';
import { AddPagesPanel } from '@/features/add-pages/AddPagesPanel';
import { PageInfoPanel } from './PageInfoPanel';

export function Inspector() {
  const tab = useUiStore((s) => s.inspectorTab);
  const setTab = useUiStore((s) => s.setInspectorTab);
  const documentKey = useEditorStore((s) => s.documentKey);

  return (
    <aside className="flex w-[296px] shrink-0 flex-col border-l bg-card" aria-label="Page settings">
      <Tabs value={tab} onValueChange={(v) => setTab(v as InspectorTab)} className="flex min-h-0 flex-1 flex-col">
        <div className="border-b p-2">
          <TabsList>
            <TabsTrigger value="page">
              <Info /> Page
            </TabsTrigger>
            <TabsTrigger value="resize">
              <Scaling /> Resize
            </TabsTrigger>
            <TabsTrigger value="add">
              <FilePlus2 /> Add pages
            </TabsTrigger>
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4" key={documentKey}>
          <TabsContent value="page">
            <PageInfoPanel />
          </TabsContent>
          <TabsContent value="resize">
            <ResizePanel />
          </TabsContent>
          <TabsContent value="add">
            <AddPagesPanel />
          </TabsContent>
        </div>
      </Tabs>
    </aside>
  );
}
