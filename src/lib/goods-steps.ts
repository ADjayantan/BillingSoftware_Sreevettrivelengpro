import type { IconName } from '@/components/icon';
import type { StateKind } from './bill-state';
import type { GoodsRow } from './schemas/home';

/** Where goods are, in words. `sign` stands beside the words where there is no icon (Durga's screens). Pure. */
export const STEP: Record<GoodsRow['status'], { sign: string; text: string; kind: StateKind; icon: IconName }> = {
  pending: { sign: '○', text: 'Not packed', kind: 'due', icon: 'clock' },
  packed: { sign: '▣', text: 'Packed', kind: 'part', icon: 'box' },
  dispatched: { sign: '➜', text: 'On the way', kind: 'part', icon: 'truck' },
  delivered: { sign: '✓', text: 'Delivered', kind: 'paid', icon: 'check' },
};
