/**
 * Registers the service worker and tells it which files make up the offline page. The page's HTML does not
 * name the ones it loads later (Durga's Sales Invoice, the offline engine), and the worker takes away
 * every file nobody named: so they are loaded first, on whatever page this is, and when they do not
 * come the copy stays as it was.
 */

const supported = (): boolean => process.env.NODE_ENV === 'production' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

export async function startServiceWorker(loadLater: () => Promise<unknown>): Promise<void> {
  if (!supported()) return;
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    const { active } = await navigator.serviceWorker.ready;
    await loadLater();
    const assets = performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name))
      .filter((url) => url.origin === window.location.origin && url.pathname.startsWith('/_next/static/'))
      .map((url) => url.pathname + url.search);
    active?.postMessage({ type: 'CACHE_SHELL', assets });
  } catch {
    // Blocked or private window, or a file that did not come: the app still works, without a new offline page.
  }
}

export async function forgetShell(): Promise<void> {
  if (!supported()) return;
  const names = await caches.keys().catch(() => []);
  await Promise.all(names.filter((name) => name.startsWith('studflow-shell')).map(async (name) => (await caches.open(name)).delete('/billing')));
}
