import { create } from 'zustand';

export type InspectorTab = 'page' | 'resize' | 'add';
export type ZoomMode = 'fit-page' | 'fit-width' | 'custom';

export const ZOOM_LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5;

interface UiState {
  inspectorTab: InspectorTab;
  zoomMode: ZoomMode;
  /** Zoom factor: 1 = 100% (1 PDF point = 1 CSS pixel × 96/72). */
  zoom: number;
  /** Page ids awaiting delete confirmation (null = dialog closed). */
  pendingDelete: string[] | null;
  exportDialogOpen: boolean;
  setInspectorTab(tab: InspectorTab): void;
  setZoomMode(mode: ZoomMode): void;
  setZoom(zoom: number): void;
  /** Reported by the workspace when it computes the zoom of a fit mode. */
  setEffectiveZoom(zoom: number): void;
  zoomIn(): void;
  zoomOut(): void;
  setPendingDelete(ids: string[] | null): void;
  setExportDialogOpen(open: boolean): void;
}

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export const useUiStore = create<UiState>()((set, get) => ({
  inspectorTab: 'page',
  zoomMode: 'fit-page',
  zoom: 1,
  pendingDelete: null,
  exportDialogOpen: false,
  setInspectorTab: (inspectorTab) => set({ inspectorTab }),
  setZoomMode: (zoomMode) => set({ zoomMode }),
  setZoom: (zoom) => set({ zoom: clampZoom(zoom), zoomMode: 'custom' }),
  setEffectiveZoom: (zoom) => set({ zoom: clampZoom(zoom) }),
  zoomIn: () => {
    const z = get().zoom;
    const next = ZOOM_LEVELS.find((l) => l > z + 0.001) ?? MAX_ZOOM;
    set({ zoom: clampZoom(next), zoomMode: 'custom' });
  },
  zoomOut: () => {
    const z = get().zoom;
    const next = [...ZOOM_LEVELS].reverse().find((l) => l < z - 0.001) ?? MIN_ZOOM;
    set({ zoom: clampZoom(next), zoomMode: 'custom' });
  },
  setPendingDelete: (pendingDelete) => set({ pendingDelete }),
  setExportDialogOpen: (exportDialogOpen) => set({ exportDialogOpen }),
}));
