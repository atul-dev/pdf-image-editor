import { FolderPlus, ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useImageStore } from '../store/image-store';

export function AddImagesBar({ pickFiles, pickFolder }: { pickFiles: () => void; pickFolder: () => void }) {
  const idle = useImageStore((s) => s.phase === 'idle');
  const skipped = useImageStore((s) => s.skipped);
  const clear = useImageStore((s) => s.clear);
  const count = useImageStore((s) => s.entries.length);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-2">
      <Button size="sm" variant="outline" onClick={pickFiles}>
        <ImagePlus /> Add images
      </Button>
      <Button size="sm" variant="outline" onClick={pickFolder}>
        <FolderPlus /> Add folder
      </Button>
      <span className="text-xs text-muted-foreground">or drop files and folders anywhere</span>
      {skipped > 0 && (
        <span className="text-xs text-muted-foreground" data-testid="skipped-count">
          · {skipped} unsupported file{skipped === 1 ? '' : 's'} skipped
        </span>
      )}
      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        disabled={!idle || count === 0}
        onClick={clear}
        data-testid="clear-images"
      >
        <Trash2 /> Clear list
      </Button>
    </div>
  );
}
