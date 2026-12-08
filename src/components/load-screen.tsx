'use client';

import { Suspense, useSyncExternalStore, type ReactNode } from 'react';
import { LoadOrElse } from './load-or-else';

/** A Durga screen whose file did not come: offline before its first use here, or a newer site. */
export const SCREEN_NOT_LOADED = 'This screen did not load. Check the internet, then press F5.';
export const screenNotLoaded = <p className="csay" role="alert">{SCREEN_NOT_LOADED}</p>;

const opening = <p className="text-muted" role="status">Opening…</p>;
const nothingChanges = (): (() => void) => () => undefined;
const inBrowser = (): boolean => true;
const onServer = (): boolean => false;

/**
 * Durga's screens are drawn only in the browser, just after their page (specs/durga-everywhere-plan.md):
 * the pages are static, so a date or a device value drawn on the server would be the build's. The
 * server and the first paint show "Opening…", as does the wait for the screen's own file.
 */
export function LoadScreen({ children }: { children: ReactNode }) {
  const browser = useSyncExternalStore(nothingChanges, inBrowser, onServer);
  if (!browser) return opening;
  return (
    <LoadOrElse fallback={screenNotLoaded}>
      <Suspense fallback={opening}>{children}</Suspense>
    </LoadOrElse>
  );
}
