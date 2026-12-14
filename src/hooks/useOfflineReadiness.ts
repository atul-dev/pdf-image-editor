import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { OfflineReadiness } from '@/lib/offline/offline-readiness';

const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

/** Registers the service worker and reports whether the app is usable offline. */
export function useOfflineReadiness(): { state: OfflineReadiness; applyUpdate: () => void } {
  const [registered, setRegistered] = useState<'pending' | 'active' | 'error'>('pending');
  const {
    offlineReady: [offlineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: swSupported && !import.meta.env.DEV,
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // A previously installed worker means all assets are already cached.
      if (registration.active && navigator.serviceWorker.controller) setRegistered('active');
    },
    onRegisterError() {
      setRegistered('error');
    },
  });

  // Covers the first-install case where the worker activates after registration.
  useEffect(() => {
    if (!swSupported || import.meta.env.DEV) return;
    let cancelled = false;
    void navigator.serviceWorker.ready.then(() => {
      if (!cancelled && navigator.serviceWorker.controller) setRegistered('active');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  let state: OfflineReadiness;
  if (!swSupported) state = 'unsupported';
  else if (import.meta.env.DEV) state = 'development';
  else if (needRefresh) state = 'update-available';
  else if (offlineReady || registered === 'active') state = 'ready';
  else if (registered === 'error') state = 'error';
  else state = 'installing';

  return { state, applyUpdate: () => void updateServiceWorker(true) };
}
