/** Saving results: single downloads, ZIP archives and direct writes to a folder. */

import { createZip, planZipParts, type ZipEntry } from './zip';

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Builds and downloads one archive, or several when the batch exceeds ZIP limits. */
export async function downloadZip(
  entries: readonly ZipEntry[],
  baseFileName: string,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<number> {
  const parts = planZipParts(entries);
  let done = 0;
  for (let i = 0; i < parts.length; i++) {
    const zip = await createZip(parts[i]!, {
      signal: options.signal,
      onProgress: (n) => options.onProgress?.(done + n, entries.length),
    });
    done += parts[i]!.length;
    downloadBlob(zip, parts.length === 1 ? `${baseFileName}.zip` : `${baseFileName}-part-${i + 1}.zip`);
  }
  return parts.length;
}

interface DirectoryHandleLike {
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }>;
}

/** Picks a folder name inside `parent` that doesn't exist yet: "name", "name (2)", … */
async function createUniqueFolder(parent: DirectoryHandleLike, name: string): Promise<DirectoryHandleLike> {
  for (let n = 1; n < 10_000; n++) {
    const candidate = n === 1 ? name : `${name} (${n})`;
    try {
      await parent.getDirectoryHandle(candidate);
    } catch {
      return parent.getDirectoryHandle(candidate, { create: true });
    }
  }
  throw new Error('Could not create an output folder.');
}

/**
 * Writes all results into a NEW sub-folder of a folder the user picks, so
 * nothing in that folder (including the originals) can be overwritten.
 * Returns the sub-folder name, or null if the user dismissed the picker.
 */
export async function saveToFolder(
  entries: readonly ZipEntry[],
  folderName: string,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<string | null> {
  const picker = (window as unknown as { showDirectoryPicker(o: object): Promise<DirectoryHandleLike> }).showDirectoryPicker;
  let root: DirectoryHandleLike;
  try {
    root = await picker({ id: 'image-tools-output', mode: 'readwrite' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
  const target = await createUniqueFolder(root, folderName);
  const dirs = new Map<string, DirectoryHandleLike>([['', target]]);
  const dirFor = async (path: string): Promise<DirectoryHandleLike> => {
    const existing = dirs.get(path);
    if (existing) return existing;
    const slash = path.lastIndexOf('/');
    const parent = await dirFor(slash < 0 ? '' : path.slice(0, slash));
    const handle = await parent.getDirectoryHandle(path.slice(slash + 1), { create: true });
    dirs.set(path, handle);
    return handle;
  };
  for (let i = 0; i < entries.length; i++) {
    options.signal?.throwIfAborted();
    const { path, data } = entries[i]!;
    const slash = path.lastIndexOf('/');
    const dir = await dirFor(slash < 0 ? '' : path.slice(0, slash));
    const handle = await dir.getFileHandle(path.slice(slash + 1), { create: true });
    const writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
    options.onProgress?.(i + 1, entries.length);
  }
  return target.name;
}
