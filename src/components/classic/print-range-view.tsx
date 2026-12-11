'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';
import type { BatchForm, BatchKind, PrintChoice } from '@/lib/print-batch-form';

const PrintRange = lazy(() => import('./print-range').then((module) => ({ default: module.PrintRange })));
export function PrintRangeView(props: { kind: BatchKind; choices: readonly PrintChoice[]; initial?: Partial<BatchForm> }) {
  return <LoadScreen><PrintRange {...props} /></LoadScreen>;
}
