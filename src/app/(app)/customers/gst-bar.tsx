'use client';

import { useEffect, useRef } from 'react';
import { isEnter } from '@/components/enter-advance';
import { altLetter } from '@/lib/classic-keys';
import { cleanGstin } from '@/lib/customer-form';
import { GST_SAY } from '@/lib/gst-check';

/**
 * Verify & Add over Durga's Party Master (specs/gst-verify.md): the GST No of a business, and one button that
 * makes a party of it. Enter in the box presses it, and so does Alt+V from anywhere on the screen.
 */
export function GstBar({ gstin, onGstin, onVerify, busy, say }: {
  gstin: string;
  onGstin: (gstin: string) => void;
  onVerify: () => void;
  busy: boolean;
  /** What came of it; null shows what the box is for. */
  say: string | null;
}) {
  const latest = useRef({ onVerify, busy });
  useEffect(() => {
    latest.current = { onVerify, busy };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (altLetter(event) !== 'v') return;
      event.preventDefault();
      // A question on the screen is answered first.
      if (!latest.current.busy && !document.querySelector('dialog[open]')) latest.current.onVerify();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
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
      <button type="button" className="cbtn cver-btn" data-alt={busy ? undefined : 'v'} disabled={busy} onClick={onVerify}><span><u>V</u>erify &amp; Add</span></button>
      {say ? <span role="status" className="csay">{say}</span> : <span className="cnote">{GST_SAY.hint}</span>}
    </section>
  );
}
