'use client';

import { FindInput } from '@/components/find-input';
import { Typeahead } from '@/components/typeahead';
import * as f from '@/lib/bill-form';
import { shortBillNo } from '@/lib/entry-mode';
import { addDays } from '@/lib/india';
import { searchCustomers, type Option } from '@/lib/master-search';
import type { Customer } from '@/lib/schemas/masters';
import { AddressBox, addLabel } from './bill-parts';
import { NewCustomer } from './new-customer';
import type { BillEditorState } from './use-bill-editor';
import type { InvoiceState } from './use-invoice';

/** The head of Durga's Sales Invoice: Invoice Type, Invoice No. (in Find, the box that looks for one), Date, Party Code and Party Name. */
export function InvoiceHead({ s, i }: { s: BillEditorState; i: InvoiceState }) {
  const { form, isFound, shut } = i;
  const { customer, newCustomer } = form;
  const issued = i.found.doc?.invoice ?? null;
  /** A bill already made keeps what GST keeps: its type, date and party. */
  const fixed = shut || isFound;
  const party = {
    picked: customer !== null, disabled: fixed || newCustomer !== null, search: searchCustomers, onPick: (option: Option<Customer>) => i.pickParty(option.value),
    add: customer ? undefined : { label: addLabel, onAdd: s.openNew },
  };
  return (
    <section className="cbox chead" aria-label="Invoice">
      <div className="crow">
        <label className="clabel cord-lab" htmlFor="c-type">Invoice Type.</label>
        <select id="c-type" className="cfield w-32" disabled={fixed} value={form.type} onChange={(event) => i.setForm((old) => f.changeType(old, event.target.value === 'job_work' ? 'job_work' : 'supply'))}>
          <option value="supply">REGULAR</option>
          <option value="job_work">LABOUR</option>
        </select>
        <label className="clabel ml-2" htmlFor="g-no">Invoice No.</label>
        {i.finding ? (
          <FindInput scope="bills"
            id="g-no" className="cinvno-in" aria-label="Find a bill: its number or party" placeholder="Number or party" data-enter-skip autoComplete="off" maxLength={60} value={i.findText} readOnly={i.busy}
            onText={i.setFindText}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== 'Escape') return;
              event.preventDefault();
              if (event.key === 'Enter') void i.findBill();
              else i.clear();
            }}
          />
        ) : (
          <output id="g-no" className="cinvno" title={issued?.invoice_no}>{issued ? shortBillNo(issued.invoice_no, i.today) : 'On Save'}</output>
        )}
        <span className="cord-date">
          <label className="clabel" htmlFor="g-date">Date</label>
          <input
            id="g-date" className="cfield" data-box="date" type="date" min={addDays(form.today, -31)} max={form.today} disabled={fixed} value={form.invoiceDate}
            onChange={(event) => i.patch({ invoiceDate: event.target.value || form.today })}
          />
        </span>
      </div>
      <div className="crow cord-party">
        <span className="clabel cord-lab">Party Code / Name</span>
        <div className="cdrop cdrop-code" data-place="party"><Typeahead inputLabel="Party Code" text={customer ? (customer.party_code ?? '') : i.partyCode} onText={(text) => i.typeParty('code', text)} {...party} /></div>
        <div className="cdrop cdrop-name"><Typeahead inputLabel="Party Name" text={newCustomer?.name || form.customerText} onText={(text) => i.typeParty('name', text)} {...party} /></div>
      </div>
      {!isFound && customer && s.onlyHere === customer.id ? <p className="cnote">New party, saved on this device so far</p> : null}
      {i.cancelled ? <p className="cwarn">✕ Cancelled{issued?.cancellation_reason ? `: ${issued.cancellation_reason}` : ''}</p> : null}
      {!isFound && customer && s.needsAddress ? (
        <AddressBox
          key={customer.id} customer={customer} engine={s.engine}
          onSaved={(saved) => {
            const next = { ...s.latest.current, customer: saved };
            s.patch({ customer: saved });
            s.setError(null);
            s.putCursor(f.firstUnfinished(next));
          }}
        />
      ) : null}
      {!isFound && newCustomer ? (
        <NewCustomer
          key={newCustomer.id} value={newCustomer} engine={s.engine}
          onChange={(value) => s.patch({ newCustomer: value })} onUse={s.takeNew}
          onCancel={() => {
            s.setError(null);
            s.patch({ newCustomer: null });
            s.putCursor({ place: 'customer' });
          }}
        />
      ) : null}
      {s.engine || isFound ? null : <p className="cwarn">This browser cannot keep bills. If the PC stops, an unsaved bill is lost.</p>}
      {s.noCompany && !isFound ? <p className="cwarn">Bills carry your company details: fill in the Company page first.</p> : null}
    </section>
  );
}
