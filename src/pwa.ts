/**
 * Registers the offline service worker in production builds.
 *
 * Development is deliberately left alone: a worker caching module responses gets in the way of
 * Vite's hot reload, and offline installability only matters for the built app.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .catch(() => {
        // Offline support is an enhancement; a failed registration must not break the app.
      });
  });
}
