'use client';

import { useState } from 'react';
import { isEnter } from '@/components/enter-advance';
import { Field, Notice } from '@/components/field';
import { cleanGstin } from '@/lib/customer-form';
import { GST_SAY, verifyGst, type GstFacts } from '@/lib/gst-check';

/**
 * Verify & Add on the Company page (specs/gst-verify.md): our own GST No brings our name and address into the
 * boxes below. It saves nothing: what stands on every bill is looked at by the owner first.
 */
export function GstFill({ onFound }: { onFound: (facts: GstFacts) => void }) {
  const [gstNo, setGstNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);

  async function verify(): Promise<void> {
    if (busy) return;
    // companyInput takes no other state: said before a check is paid for.
    if (gstNo !== '' && !gstNo.startsWith('33')) return setMessage({ tone: 'warn', text: GST_SAY.ownState });
    setBusy(true);
    setMessage({ tone: 'info', text: GST_SAY.checking });
    const got = await verifyGst(gstNo);
    setBusy(false);
    if ('say' in got) return setMessage({ tone: 'warn', text: got.say });
    onFound(got.facts);
    setMessage({ tone: 'info', text: GST_SAY.companyFilled });
  }

  return (
    <section className="card mb-4" aria-label="Verify & Add">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="GST No" className="w-64">
          <input
            className="field uppercase" autoComplete="off" spellCheck={false} readOnly={busy} value={gstNo}
            onChange={(event) => setGstNo(cleanGstin(event.target.value))}
            onKeyDown={(event) => {
              if (!isEnter(event)) return;
              event.preventDefault();
              void verify();
            }}
          />
        </Field>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void verify()}>Verify &amp; Add</button>
        <p className="min-w-60 flex-1 py-2.5 text-muted">{GST_SAY.companyHint}</p>
      </div>
      {message ? <div className="mt-3"><Notice tone={message.tone}>{message.text}</Notice></div> : null}
    </section>
  );
}
