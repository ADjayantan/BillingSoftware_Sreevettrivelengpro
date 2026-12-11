'use client';

import { useRef, useState } from 'react';
import { focusLater } from '@/components/classic/focus-later';
import { isEnter } from '@/components/enter-advance';
import { Field, Notice } from '@/components/field';
import { cleanGstin } from '@/lib/customer-form';
import { GST_SAY, verifyGst, type GstFacts } from '@/lib/gst-check';

function verifiedCompanySay({ name, address }: GstFacts): string {
  const place = address.split('\n').map((part) => part.trim()).filter(Boolean).join(', ');
  return `GST No is Active: ${name}${place ? ` — ${place}` : ''}. Press Add to fill the boxes below`;
}

/**
 * Verify, then Add on the Company page (specs/gst-verify.md): Verify checks our own GST No and shows the
 * office's record first; Add puts the name, address and GSTIN into the boxes below if wanted.
 */
export function GstFill({ onFound }: { onFound: (facts: GstFacts) => void }) {
  const [gstNo, setGstNo] = useState('');
  const [verified, setVerified] = useState<GstFacts | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const canAdd = verified !== null && verified.gstin === gstNo && !busy;

  async function verify(): Promise<void> {
    if (busy) return;
    if (verified && verified.gstin === gstNo) {
      focusLater(() => addButton.current);
      return;
    }
    setVerified(null);
    // companyInput takes no other state: said before a check is paid for.
    if (gstNo !== '' && !gstNo.startsWith('33')) return setMessage({ tone: 'warn', text: GST_SAY.ownState });
    setBusy(true);
    setMessage({ tone: 'info', text: GST_SAY.checking });
    const got = await verifyGst(gstNo);
    setBusy(false);
    if ('say' in got) return setMessage({ tone: 'warn', text: got.say });
    setVerified(got.facts);
    setMessage({ tone: 'info', text: verifiedCompanySay(got.facts) });
    focusLater(() => addButton.current);
  }

  function add(): void {
    if (!verified || verified.gstin !== gstNo || busy) return;
    onFound(verified);
    setVerified(null);
    setMessage({ tone: 'info', text: GST_SAY.companyFilled });
  }

  return (
    <section className="card mb-4" aria-label="Verify & Add">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="GST No" className="w-64">
          <input
            className="field uppercase" autoComplete="off" spellCheck={false} readOnly={busy} value={gstNo}
            onChange={(event) => {
              const next = cleanGstin(event.target.value);
              setGstNo(next);
              if (verified && verified.gstin !== next) setVerified(null);
            }}
            onKeyDown={(event) => {
              if (!isEnter(event)) return;
              event.preventDefault();
              void verify();
            }}
          />
        </Field>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void verify()}>Verify</button>
        <button ref={addButton} className="btn btn-primary" type="button" disabled={!canAdd} onClick={add}>Add</button>
        <p className="min-w-60 flex-1 py-2.5 text-muted">{GST_SAY.companyHint}</p>
      </div>
      {message ? <div className="mt-3"><Notice tone={message.tone}>{message.text}</Notice></div> : null}
    </section>
  );
}
