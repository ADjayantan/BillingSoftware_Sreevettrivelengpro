// This device's copy of the billing page, for when the internet is gone (src/lib/service-worker.ts and
// public/sw.js). The service worker keeps the files the billing page names and those the page that asks has
// loaded, and takes away every other: so whatever page asks must first have loaded what the billing
// page loads later, or the copy would lose Durga's Sales Invoice.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const posted: unknown[] = [];
const loadedFiles = ['/_next/static/chunks/frame.js'];

beforeEach(() => {
  posted.length = 0;
  loadedFiles.length = 1;
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubGlobal('window', { location: { origin: 'https://studflow.test' } });
  vi.stubGlobal('navigator', {
    serviceWorker: { register: () => Promise.resolve(), ready: Promise.resolve({ active: { postMessage: (message: unknown) => posted.push(message) } }) },
  });
  vi.spyOn(performance, 'getEntriesByType').mockImplementation(() => [...loadedFiles.map((path) => ({ name: `https://studflow.test${path}` })), { name: 'https://elsewhere.test/_next/static/x.js' }, { name: 'https://studflow.test/api/ping' }] as PerformanceEntryList);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('the offline copy', () => {
  it('is asked for once what the billing page loads later has come, and has it', async () => {
    const { startServiceWorker } = await import('@/lib/service-worker');
    await startServiceWorker(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      loadedFiles.push('/_next/static/chunks/invoice.js');
    });
    expect(posted).toEqual([{ type: 'CACHE_SHELL', assets: ['/_next/static/chunks/frame.js', '/_next/static/chunks/invoice.js'] }]);
  });

  it('stays as it was when that did not come', async () => {
    const { startServiceWorker } = await import('@/lib/service-worker');
    await startServiceWorker(() => Promise.reject(new Error('no internet')));
    expect(posted).toEqual([]);
  });

  it('is not made, and nothing is loaded for it, where there is none', async () => {
    vi.stubGlobal('navigator', {});
    const { startServiceWorker } = await import('@/lib/service-worker');
    const load = vi.fn(() => Promise.resolve());
    await startServiceWorker(load);
    expect(load).not.toHaveBeenCalled();
  });
});
