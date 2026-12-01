'use client';

import { useSyncExternalStore } from 'react';
import { financialYear, istDate } from '@/lib/india';

const noChange = (): (() => void) => () => undefined;

/** The financial year by this device's clock: the static billing page was built on another day. */
export function ClassicYear() {
  const year = useSyncExternalStore(noChange, () => financialYear(istDate(new Date())), () => '');
  return year === '' ? null : <span>Year {year}</span>;
}
