'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Field } from '@/components/field';
import { addressSaved } from '@/lib/add-customer';
import * as f from '@/lib/bill-form';
import type { OfflineEngine } from '@/lib/offline';
import type { Customer } from '@/lib/schemas/masters';

// Parts of Durga's Sales Invoice (classic-invoice.tsx), kept from the bill screen of the new look,
// which is gone (specs/durga-everywhere-plan.md).
export const addLabel = (typed: string): string => `+ Add ‘${typed}’ as new customer`;

/** Rule 46, where it is needed: the bill stays as it is, and the customer gets the address for good. */
export function AddressBox({ customer, engine, onSaved }: { customer: Customer; engine: OfflineEngine | null; onSaved: (customer: Customer) => void }) {
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(): Promise<void> {
    if (busy) return;
    if (address.trim() === '') return setProblem('Type the address');
    setBusy(true);
    const result = await addressSaved(customer, address, engine).catch(() => ({ problem: 'The address could not be kept. Try again.' }));
    setBusy(false);
    if ('customer' in result) onSaved(result.customer);
    else setProblem(result.problem);
  }

  return (
    <div
      className="mt-3 flex flex-wrap items-end gap-2"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        void save();
      }}
    >
      <Field label={`Address of ${customer.name}`} hint="Needed on a bill of ₹50,000 or more" error={problem} className="min-w-64 flex-1">
        <textarea data-place="address" data-enter-skip className="field" rows={2} maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} />
      </Field>
      <button type="button" className="btn mb-7" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save address'}</button>
    </div>
  );
}

export function Lots({ form, onChange }: { form: f.BillForm; onChange: (lotId: string, change: Partial<f.FormReturn>) => void }) {
  if (!form.customer) return null;
  return (
    <section className="grid gap-3 px-4.5 pt-4 pb-4.5" aria-label="Customer material going back">
      <h2 className="card-title text-base">Material going back</h2>
      {form.lots.length === 0 ? (
        <p className="text-muted">No material of this customer is here. <Link className="underline" href="/job-work?new">Material came in</Link></p>
      ) : null}
      {form.lots.map((lot) => {
        const entry = form.returns[lot.id] ?? f.blankReturn;
        const after = f.returnBalance(lot, entry);
        const touched = entry.returned !== '' || entry.scrap !== '';
        return (
          <div key={lot.id} className="grid grid-cols-2 items-end gap-2 border-b border-line pb-3 last:border-0 last:pb-0 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr]">
            <div className="col-span-2 self-center sm:col-span-3 lg:col-span-1">
              <p className="font-semibold">Party DC {lot.party_dc_no} · {lot.material_grade}</p>
              <p className="text-sm text-muted">Holding {lot.balance_weight_kg} of {lot.inward_weight_kg} kg</p>
            </div>
            <Field label="Return kg"><input className="field num" inputMode="decimal" aria-label={`Return kg for ${lot.party_dc_no}`} value={entry.returned} onChange={(event) => onChange(lot.id, { returned: event.target.value.trim() })} /></Field>
            <Field label="Scrap kg"><input className="field num" inputMode="decimal" aria-label={`Scrap kg for ${lot.party_dc_no}`} value={entry.scrap} onChange={(event) => onChange(lot.id, { scrap: event.target.value.trim() })} /></Field>
            <Field label="Pieces"><input className="field num" data-enter-skip inputMode="numeric" aria-label={`Pieces for ${lot.party_dc_no}`} value={entry.pieces} onChange={(event) => onChange(lot.id, { pieces: event.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Goods value ₹"><input className="field num" data-enter-skip inputMode="decimal" aria-label={`Goods value for ${lot.party_dc_no}`} value={entry.value} onChange={(event) => onChange(lot.id, { value: event.target.value.trim() })} /></Field>
            <label className="flex min-h-12 items-center gap-2">
              <input className="size-5" data-enter-skip type="checkbox" checked={entry.close} disabled={!touched} onChange={(event) => onChange(lot.id, { close: event.target.checked })} /> Close lot
            </label>
            {touched ? (
              <p className={`col-span-2 text-sm sm:col-span-3 lg:col-span-6 ${after?.over_returned ? 'font-semibold text-warn' : 'text-muted'}`}>
                {after === null ? 'Check the weights' : after.over_returned ? `${after.balance_kg} kg: more than came in` : `Balance after this challan: ${after.balance_kg} kg`}
              </p>
            ) : null}
            {entry.close && after && !after.within_tolerance ? (
              <Field label="Why close with this balance?" className="col-span-2 sm:col-span-3 lg:col-span-6"><input className="field" required minLength={3} maxLength={300} value={entry.reason} onChange={(event) => onChange(lot.id, { reason: event.target.value })} /></Field>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
