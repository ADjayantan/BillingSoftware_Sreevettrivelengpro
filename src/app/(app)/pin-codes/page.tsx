'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const PinCode = lazy(() => import('./classic-pin-code'));

export default function PinCodePage() {
  return <LoadScreen><PinCode /></LoadScreen>;
}
