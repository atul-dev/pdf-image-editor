import { useCallback, useMemo, useState } from 'react';
import type { Size } from '@/types/document';
import { getPreset, orient, orientationOf, matchPreset, type Orientation, type PageSizeChoice } from '@/lib/pdf/page-sizes';
import { fromPoints, isValidPageLength, roundForUnit, toPoints, type Unit } from '@/utils/units';

export interface PageSizeFormState {
  choice: PageSizeChoice;
  orientation: Orientation;
  unit: Unit;
  width: string;
  height: string;
}

function display(points: number, unit: Unit): string {
  return String(roundForUnit(fromPoints(points, unit), unit));
}

export function stateFromSize(size: Size, unit: Unit = 'mm'): PageSizeFormState {
  return {
    choice: matchPreset(size) ?? 'custom',
    orientation: orientationOf(size),
    unit,
    width: display(size.width, unit),
    height: display(size.height, unit),
  };
}

export function parseFormSize(state: PageSizeFormState): { size: Size | null; error: string | null } {
  if (state.choice !== 'custom') return { size: orient(getPreset(state.choice).size, state.orientation), error: null };
  const w = Number.parseFloat(state.width.replace(',', '.'));
  const h = Number.parseFloat(state.height.replace(',', '.'));
  if (!Number.isFinite(w) || !Number.isFinite(h)) return { size: null, error: 'Enter a width and a height.' };
  const size = { width: toPoints(w, state.unit), height: toPoints(h, state.unit) };
  if (!isValidPageLength(size.width) || !isValidPageLength(size.height)) {
    return { size: null, error: 'Each side must be between 1.1 mm and 5080 mm (3–14400 pt).' };
  }
  return { size, error: null };
}

export function usePageSizeForm(initial: PageSizeFormState) {
  const [state, setState] = useState<PageSizeFormState>(initial);
  const parsed = useMemo(() => parseFormSize(state), [state]);

  const setChoice = useCallback((choice: PageSizeChoice) => {
    setState((s) => {
      if (choice === 'custom') return { ...s, choice };
      const size = orient(getPreset(choice).size, s.orientation);
      return { ...s, choice, width: display(size.width, s.unit), height: display(size.height, s.unit) };
    });
  }, []);

  const setOrientation = useCallback((orientation: Orientation) => {
    setState((s) => {
      if (s.orientation === orientation) return s;
      // Swap the two sides, which is what changing orientation means for any size.
      return { ...s, orientation, width: s.height, height: s.width };
    });
  }, []);

  const setUnit = useCallback((unit: Unit) => {
    setState((s) => {
      const { size } = parseFormSize(s);
      if (!size) return { ...s, unit };
      return { ...s, unit, width: display(size.width, unit), height: display(size.height, unit) };
    });
  }, []);

  const setDimension = useCallback((key: 'width' | 'height', value: string) => {
    setState((s) => {
      const next = { ...s, [key]: value, choice: 'custom' as const };
      const { size } = parseFormSize(next);
      return size && size.width !== size.height ? { ...next, orientation: orientationOf(size) } : next;
    });
  }, []);

  const reset = useCallback((next: PageSizeFormState) => setState(next), []);

  return { state, size: parsed.size, error: parsed.error, setChoice, setOrientation, setUnit, setDimension, reset };
}

export type PageSizeForm = ReturnType<typeof usePageSizeForm>;
