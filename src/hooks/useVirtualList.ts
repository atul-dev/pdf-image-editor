import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Fixed-row-height list virtualization: only rows within the viewport (plus
 * overscan) are mounted, so documents with thousands of pages keep a small DOM.
 */
export function useVirtualList(ref: RefObject<HTMLElement | null>, count: number, rowHeight: number, overscan = 6) {
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => setScrollTop(el.scrollTop);
    const measure = () => setViewport(el.clientHeight);
    measure();
    el.addEventListener('scroll', onScroll, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      observer?.disconnect();
    };
  }, [ref]);

  // Unmeasured containers (e.g. before layout) assume a typical viewport.
  const height = viewport > 0 ? viewport : 1000;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const end = Math.min(count, Math.ceil((scrollTop + height) / rowHeight) + overscan);

  /** Scrolls the minimum amount needed to show row `index`. */
  const scrollToIndex = useCallback(
    (index: number) => {
      const el = ref.current;
      if (!el || index < 0) return;
      const top = index * rowHeight;
      const visible = el.clientHeight || height;
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top + rowHeight > el.scrollTop + visible) el.scrollTop = top + rowHeight - visible;
    },
    [ref, rowHeight, height],
  );

  return { start, end, paddingTop: start * rowHeight, paddingBottom: (count - end) * rowHeight, scrollToIndex };
}
