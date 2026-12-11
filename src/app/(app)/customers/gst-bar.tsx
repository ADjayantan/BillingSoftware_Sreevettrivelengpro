'use client';

import { useEffect, useRef } from 'react';
import { isEnter } from '@/components/enter-advance';
import { altLetter } from '@/lib/classic-keys';
import { cleanGstin } from '@/lib/customer-form';
import { GST_SAY } from '@/lib/gst-check';

/**
 * Verify, then Add over Durga's Party Master (specs/gst-verify.md): Verify checks a GST No (Enter in the box,
 * or Alt+V); Add saves the checked business as a party if wanted (Alt+A).
 */
export function GstBar({ gstin, onGstin, onVerify, onAdd, canAdd, busy, say }: {
  gstin: string;
  onGstin: (gstin: string) => void;
  onVerify: () => void;
  onAdd: () => void;
  canAdd: boolean;
  busy: boolean;
  /** What came of it; null shows what the box is for. */
  say: string | null;
}) {
  const latest = useRef({ onVerify, onAdd, canAdd, busy });
  useEffect(() => {
    latest.current = { onVerify, onAdd, canAdd, busy };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const letter = altLetter(event);
      if (letter !== 'v' && letter !== 'a') return;
      if (letter === 'a' && !latest.current.canAdd) return;
      event.preventDefault();
      // A question on the screen is answered first.
      if (latest.current.busy || document.querySelector('dialog[open]')) return;
      if (letter === 'v') latest.current.onVerify();
      else latest.current.onAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const addOn = canAdd && !busy;
  return (
    <section className="cbox cver" aria-label="Verify & Add">
      <label className="clabel" htmlFor="p-verify">GST No</label>
      <input
        id="p-verify" className="cfield" data-enter-skip autoComplete="off" spellCheck={false} readOnly={busy} value={gstin}
        onChange={(event) => onGstin(cleanGstin(event.target.value))}
        onKeyDown={(event) => {
          if (!isEnter(event)) return;
          event.preventDefault();
          onVerify();
        }}
      />
      <button type="button" className="cbtn cver-btn" data-alt={busy ? undefined : 'v'} disabled={busy} onClick={onVerify}><span><u>V</u>erify</span></button>
      <button type="button" className="cbtn cver-btn" data-alt={addOn ? 'a' : undefined} disabled={!addOn} onClick={onAdd}><span><u>A</u>dd</span></button>
      {say ? <span role="status" className="csay" title={say}>{say}</span> : <span className="cnote">{GST_SAY.hint}</span>}
    </section>
  );
}
