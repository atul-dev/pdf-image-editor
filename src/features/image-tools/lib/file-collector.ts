/**
 * Gathers image files from file inputs and drag & drop, including whole
 * folders with nested sub-folders. Only File handles are collected here; no
 * file is read until it is processed.
 */

import { detectFormat } from './formats';
import { normalizePath } from './paths';
import type { InputFormat } from './types';

export interface CollectedFile {
  file: File;
  path: string;
  format: InputFormat;
}

export interface CollectResult {
  files: CollectedFile[];
  /** Files that were found but are not supported images. */
  skipped: number;
}

function isHidden(path: string): boolean {
  return path.split('/').some((part) => part.startsWith('.') || part === '__MACOSX' || part === 'Thumbs.db');
}

function accept(file: File, rawPath: string, out: CollectResult): void {
  const path = normalizePath(rawPath || file.name);
  if (!path || isHidden(path)) return;
  const format = detectFormat(file);
  if (format) out.files.push({ file, path, format });
  else out.skipped += 1;
}

/** Files from <input type="file"> (with or without `webkitdirectory`). */
export function collectFromFileList(list: FileList | readonly File[]): CollectResult {
  const out: CollectResult = { files: [], skipped: 0 };
  for (const file of Array.from(list)) accept(file, file.webkitRelativePath || file.name, out);
  return out;
}

interface EntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
}

function readAllEntries(dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = dir.createReader();
  const all: FileSystemEntry[] = [];
  return new Promise((resolve, reject) => {
    // readEntries returns results in batches (100 in Chrome) until an empty batch.
    const next = () =>
      reader.readEntries((batch) => {
        if (batch.length === 0) resolve(all);
        else {
          all.push(...batch);
          next();
        }
      }, reject);
    next();
  });
}

function entryFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

async function walk(entry: FileSystemEntry, out: CollectResult): Promise<void> {
  const e = entry as EntryLike;
  if (e.isFile) {
    try {
      accept(await entryFile(entry as FileSystemFileEntry), e.fullPath, out);
    } catch {
      out.skipped += 1;
    }
  } else if (e.isDirectory) {
    if (isHidden(normalizePath(e.fullPath))) return;
    for (const child of await readAllEntries(entry as FileSystemDirectoryEntry)) await walk(child, out);
  }
}

/**
 * Files and folders from a drop. `webkitGetAsEntry` must be called
 * synchronously inside the drop handler, so call this before any `await`.
 */
export function collectFromDataTransfer(dataTransfer: DataTransfer): Promise<CollectResult> {
  const entries: FileSystemEntry[] = [];
  const looseFiles: File[] = [];
  for (const item of Array.from(dataTransfer.items ?? [])) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
    else {
      const file = item.getAsFile();
      if (file) looseFiles.push(file);
    }
  }
  if (entries.length === 0 && looseFiles.length === 0) looseFiles.push(...Array.from(dataTransfer.files));
  return (async () => {
    const out = collectFromFileList(looseFiles);
    for (const entry of entries) await walk(entry, out);
    return out;
  })();
}
