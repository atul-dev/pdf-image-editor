/** Path helpers: relative paths are always '/'-separated, without a leading slash. */

export function normalizePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .map((part) => part.replace(/[<>:"|?*]/g, '_'))
    .join('/');
}

export function replaceExtension(path: string, extension: string): string {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  return `${dot > slash ? path.slice(0, dot) : path}.${extension}`;
}

/**
 * Hands out unique output paths. Two inputs mapping to the same output
 * (e.g. photo.png and photo.jpg both → photo.webp, or the same name dropped twice)
 * get "name (2).ext", "name (3).ext"… Comparison is case-insensitive because
 * Windows and macOS file systems are.
 */
export class UniquePathAllocator {
  private readonly used = new Set<string>();

  allocate(path: string): string {
    let candidate = path;
    const slash = path.lastIndexOf('/');
    const dot = path.lastIndexOf('.');
    const base = dot > slash ? path.slice(0, dot) : path;
    const ext = dot > slash ? path.slice(dot) : '';
    for (let n = 2; this.used.has(candidate.toLowerCase()); n++) candidate = `${base} (${n})${ext}`;
    this.used.add(candidate.toLowerCase());
    return candidate;
  }

  reset(): void {
    this.used.clear();
  }
}
