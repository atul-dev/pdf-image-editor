/**
 * Offline readiness model.
 *
 * - `unsupported`: no service worker support — the app works online only.
 * - `development`: the dev server doesn't install a service worker.
 * - `installing`: first visit, assets are being downloaded and cached.
 * - `ready`: every asset is cached; the app works without a connection.
 * - `update-available`: a newer version is cached and waiting for a reload.
 * - `error`: the service worker could not be installed.
 */
export type OfflineReadiness = 'unsupported' | 'development' | 'installing' | 'ready' | 'update-available' | 'error';

export function describeReadiness(state: OfflineReadiness): { label: string; detail: string } {
  switch (state) {
    case 'ready':
      return {
        label: 'Offline ready',
        detail: 'All app files are cached on this device. The editor works without an internet connection.',
      };
    case 'installing':
      return {
        label: 'Preparing offline mode…',
        detail: 'Downloading app files for offline use. Keep this page open until it says “Offline ready”.',
      };
    case 'update-available':
      return {
        label: 'Update available',
        detail: 'A new version has been downloaded. Reload to use it (export your work first).',
      };
    case 'error':
      return {
        label: 'Offline unavailable',
        detail:
          'The offline cache could not be installed (private browsing or storage may be blocked). The editor still works while online.',
      };
    case 'unsupported':
      return { label: 'Online only', detail: 'This browser does not support service workers, so offline mode is unavailable.' };
    case 'development':
      return { label: 'Dev mode', detail: 'Offline caching is only enabled in production builds.' };
  }
}
