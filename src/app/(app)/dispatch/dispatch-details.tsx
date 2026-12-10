'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { focusLater } from '@/components/classic/focus-later';
import { api } from '@/lib/api-client';
import { DISPATCH_SAY, dispatchChanges, dispatchFromDelivery, dispatchProblem, type DispatchBox, type DispatchForm } from '@/lib/dispatch-form';
import { STEP } from '@/lib/goods-steps';
import type { ChallanFound } from '@/lib/schemas/orders';
import { MODES } from '../billing/transport-fields';

type Delivery = ChallanFound['delivery'];

const STEPS = Object.keys(STEP) as Delivery['status'][];

/**
 * StudFlow's own, beside Durga's Delivery Challan: how a saved challan's goods go, and where they are.
 * In the place of the saved challans; only what changed here goes to the cloud (dispatchChanges).
 */
export function DispatchDetails({ delivery, shut, failed, onSaid, onSaved }: {
  delivery: Delivery;
  /** A cancelled challan is only shown. */
  shut: boolean;
  failed: (reply: { code: string; message: string }) => string;
  onSaid: (words: string) => void;
  onSaved: (delivery: Delivery) => void;
}) {
  const box = useRef<HTMLElement>(null);
  const [form, setForm] = useState<DispatchForm>(() => dispatchFromDelivery(delivery));
  const [busy, setBusy] = useState(false);
  const patch = (change: Partial<DispatchForm>): void => setForm((old) => ({ ...old, ...change }));

  async function save(): Promise<void> {
    if (busy || shut) return;
    const problem = dispatchProblem(form);
    if (problem) {
      onSaid(problem.say);
      return focusLater(() => box.current?.querySelector<HTMLElement>(`[data-box="${problem.box}"]`));
    }
    const changes = dispatchChanges(delivery, form);
    if (Object.keys(changes).length === 0) return onSaid(DISPATCH_SAY.nothingChanged);
    setBusy(true);
    const reply = await api<Delivery>(`/api/deliveries/${delivery.id}`, 'PATCH', changes);
    setBusy(false);
    if (reply.ok) onSaved(reply.data);
    else onSaid(`${DISPATCH_SAY.notSaved}. ${failed(reply)}`);
  }

  /** Enter on where the goods are saves. */
  function onLastKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    void save();
  }

  const text = (name: Extract<DispatchBox, 'vehicle' | 'driver' | 'phone' | 'lr'>, label: string, extra: { maxLength: number; placeholder?: string; type?: string; className?: string }) => (
    <label className="cdd-box">
      {label}
      <input
        data-box={name} className={`cfield ${extra.className ?? ''}`} type={extra.type ?? 'text'} maxLength={extra.maxLength} placeholder={extra.placeholder} autoComplete="off" disabled={shut || busy}
        value={form[name]} onChange={(event) => patch({ [name]: event.target.value })}
      />
    </label>
  );
  return (
    <section ref={box} className="cbox cord-foot cdd" aria-label="Dispatch Details">
      <span className="ccap">Dispatch Details</span>
      <div className="cdd-grid">
        <label className="cdd-box">
          Mode
          <select data-box="mode" className="cfield" disabled={shut || busy} value={form.mode} onChange={(event) => patch({ mode: event.target.value as DispatchForm['mode'] })}>
            {MODES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {text('vehicle', 'Vehicle No', { maxLength: 20, placeholder: 'TN38AB1234', className: 'uppercase' })}
        {text('driver', 'Driver', { maxLength: 80 })}
        {text('phone', 'Driver Phone', { maxLength: 20, type: 'tel' })}
        {text('lr', 'LR No', { maxLength: 40 })}
      </div>
      <div className="crow">
        <span className="clabel" id="dd-where">Where it is</span>
        <div className="cdd-steps" role="radiogroup" aria-labelledby="dd-where">
          {STEPS.map((step) => (
            <label key={step}>
              {/* Enter, like Tab, lands on the step that is checked; the arrows move between them. */}
              <input
                type="radio" name="dd-step" data-box={step === form.status ? 'status' : undefined} data-enter-skip={step === form.status ? undefined : true} value={step} disabled={shut || busy}
                checked={form.status === step} onChange={() => patch({ status: step })} onKeyDown={onLastKey}
              />
              <span aria-hidden="true">{STEP[step].sign}</span> {STEP[step].text}
            </label>
          ))}
        </div>
        <button type="button" className="csmall ml-auto" disabled={shut || busy} onClick={() => void save()}>Save these</button>
      </div>
    </section>
  );
}
