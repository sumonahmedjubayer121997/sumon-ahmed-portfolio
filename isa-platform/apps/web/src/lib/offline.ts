import { useSyncExternalStore } from 'react';

/**
 * Whether the screen is showing a copy the service worker kept, because the network is gone (guide chapter 34).
 * The worker marks such responses with x-isa-offline: the time the copy was saved, or "none" when it had no copy
 * recent enough to show. A response from the network clears it.
 */
let offlineSince: string | null = null;
const listeners = new Set<() => void>();

export function noteResponse(res: Response): void {
  const next = res.headers.get('x-isa-offline');
  if (next === offlineSince) return;
  offlineSince = next;
  listeners.forEach((l) => l());
}

export function useOffline(): string | null {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => offlineSince,
  );
}

/** Registers the worker in production builds, where it exists. Never in development. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

/** On sign-out: the saved copies of the portfolio leave the device with the session. */
export async function clearSavedData(): Promise<void> {
  navigator.serviceWorker?.controller?.postMessage('clear-data');
  if ('caches' in window) await caches.delete('isa-data');
}
