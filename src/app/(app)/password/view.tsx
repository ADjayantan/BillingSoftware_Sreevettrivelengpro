'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicPassword = lazy(() => import('./classic-password'));

/**
 * Durga's Password Change (specs/durga-password-plan.md), the page's only screen, drawn in the browser. It
 * asks who is signed in itself (GET /api/signed-in).
 */
export function PasswordView() {
  return (
    <LoadScreen>
      <ClassicPassword />
    </LoadScreen>
  );
}
