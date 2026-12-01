'use client';

import { keepLook, type Look } from '@/lib/device-look';

/** Changes the look of this device (specs/durga-look.md): Classic, Durga's look, or the new look. */
export function LookSwitch({ to, className = '' }: { to: Look; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => keepLook(to)}>
      {to === 'classic' ? 'Classic look' : 'New look'}
    </button>
  );
}
