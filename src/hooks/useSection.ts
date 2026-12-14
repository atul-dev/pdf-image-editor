import { useCallback, useSyncExternalStore } from 'react';

/** The app's two tool sections, addressed by URL hash so they work offline and with the back button. */
export type Section = 'pdf' | 'images';

const HASH: Record<Section, string> = { pdf: '#/pdf', images: '#/images' };

export function sectionFromHash(hash: string): Section {
  return hash.startsWith('#/images') ? 'images' : 'pdf';
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useSection(): [Section, (section: Section) => void] {
  const section = useSyncExternalStore(
    subscribe,
    () => sectionFromHash(window.location.hash),
    () => 'pdf' as const,
  );
  const setSection = useCallback((next: Section) => {
    if (sectionFromHash(window.location.hash) !== next) window.location.hash = HASH[next];
  }, []);
  return [section, setSection];
}
