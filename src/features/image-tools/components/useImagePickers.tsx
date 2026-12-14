import { useRef } from 'react';
import { ACCEPT_ATTRIBUTE } from '../lib/formats';
import { collectFromFileList, type CollectResult } from '../lib/file-collector';

/** Hidden inputs for picking images or folders, plus the buttons that open them. */
export function useImagePickers(onCollected: (result: CollectResult) => void) {
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const inputs = (
    <>
      <input
        ref={filesRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        data-testid="image-file-input"
        aria-label="Choose images"
        onChange={(e) => {
          if (e.target.files) onCollected(collectFromFileList(e.target.files));
          e.target.value = '';
        }}
      />
      <input
        ref={folderRef}
        type="file"
        multiple
        className="hidden"
        data-testid="image-folder-input"
        aria-label="Choose a folder of images"
        // Non-standard attributes enabling folder selection (all major browsers).
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          if (e.target.files) onCollected(collectFromFileList(e.target.files));
          e.target.value = '';
        }}
      />
    </>
  );
  return { inputs, pickFiles: () => filesRef.current?.click(), pickFolder: () => folderRef.current?.click() };
}
