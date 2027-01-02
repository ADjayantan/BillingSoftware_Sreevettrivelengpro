'use client';

import type { ReactNode } from 'react';
import { signOut } from '@/app/login/actions';
import { api, isDown } from '@/lib/api-client';
import { clearFindHistory } from '@/lib/find-history';
import { keepCompanyName } from '@/lib/company-name';
import { offlineEngine } from '@/lib/offline';
import { forgetShell } from '@/lib/service-worker';

/**
 * Takes the customer copy, the company name and the offline page off the device before leaving,
 * but only once the cloud answers (specs/sign-out-plan.md): without it the sign-out itself cannot
 * happen, and a PC that had lost its copy and its offline page could no longer bill. A refused
 * session (401) goes on: the cloud has already let this device go.
 * The words come from the caller, drawn by the server: this file is in every page's code, and the
 * icons would come with it (specs/durga-everywhere-plan.md).
 */
export function SignOut({ className = '', children }: { className?: string; children: ReactNode }) {
  async function leave(): Promise<void> {
    const cloud = await api('/api/ping', 'GET', undefined, 8000);
    if (!cloud.ok && isDown(cloud)) {
      window.alert('Sign out needs the internet. Nothing on this device was changed.');
      return;
    }
    const engine = await offlineEngine();
    const unsent = engine ? await engine.unsent().catch(() => 0) : 0;
    if (unsent > 0 && !window.confirm(`${unsent} bill${unsent === 1 ? ' is' : 's are'} still on this device. They stay here and go out when you sign in again. Sign out?`)) return;
    await engine?.forgetMasters().catch(() => undefined);
    await forgetShell();
    clearFindHistory();
    keepCompanyName('');
    await signOut();
  }
  return (
    <form action={leave}>
      <button className={className} type="submit">{children}</button>
    </form>
  );
}
