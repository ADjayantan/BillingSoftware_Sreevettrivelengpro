import type { ReactNode } from 'react';
import { ClassicBar } from '@/components/frame/classic-bar';
import { ClassicKeys } from '@/components/frame/classic-keys';
import { ClassicStatus } from '@/components/frame/classic-status';
import { OfflineBar } from '@/components/offline-bar';

/**
 * The frame around every page, the static billing page too: it has no data in it. What it shows
 * of this device comes from this device. One look on every device, Durga's: her menu bar on top and
 * her status bar, with Sign out, at the bottom (specs/durga-everywhere-plan.md).
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <ClassicBar />
      <OfflineBar />
      <main className="page">{children}</main>
      <ClassicStatus />
      <ClassicKeys />
    </div>
  );
}
