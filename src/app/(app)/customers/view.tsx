'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { lazy, Suspense, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { Field, Notice } from '@/components/field';
import { Icon } from '@/components/icon';
import { LoadOrElse } from '@/components/load-or-else';
import { useAltN } from '@/components/use-alt-n';
import { api } from '@/lib/api-client';
import { classicNow, onLookChange } from '@/lib/device-look';
import { GST_STATES, daysBetween, isValidGstin, stateLabel } from '@/lib/india';
import { initials } from '@/lib/look';
import { decimalToPaise, formatRupees } from '@/lib/money';
import type { CustomerBalance } from '@/lib/schemas/home';
import type { Customer } from '@/lib/schemas/masters';

const rupees = (decimal: string): string => formatRupees(Math.abs(decimalToPaise(decimal)));

/**
 * What a customer owes: on bills, of which late, with what is left of the dues from before, less what is left
 * of its payments (its advance). A minus is what we owe them, or what it paid ahead.
 */
function Balance({ row, today }: { row: CustomerBalance; today: string }) {
  const balance = decimalToPaise(row.balance);
  const before = decimalToPaise(row.opening_due);
  const advance = decimalToPaise(row.advance);
  const late = decimalToPaise(row.overdue);
  const href = `/invoices?customer=${row.id}${row.bills > 0 ? '&show=open' : ''}`;
  return (
    <Link href={href} prefetch={false} className="block hover:underline">
      <b className={`block font-semibold whitespace-nowrap ${balance === 0 ? 'font-normal text-muted' : ''}`}>{balance === 0 ? '—' : rupees(row.balance)}</b>
      {balance < 0 ? <small className="block text-[13px] text-paid">{advance > 0 ? 'advance' : 'we owe them'}</small> : null}
      {before > 0 && balance > 0 ? <small className="block text-[13px] text-muted">{decimalToPaise(row.on_bills) === 0 && advance === 0 ? 'from before' : `${rupees(row.opening_due)} of it from before`}</small> : null}
      {before < 0 && balance > 0 ? <small className="block text-[13px] text-muted">less {rupees(row.opening_due)} we owe them</small> : null}
      {advance > 0 && balance > 0 ? <small className="block text-[13px] text-muted">less {rupees(row.advance)} advance</small> : null}
      {late > 0 ? <small className="block text-[13px] font-semibold text-warn lg:hidden">{rupees(row.overdue)} late</small> : null}
      {late > 0 && row.oldest ? <small className="block text-[13px] text-warn max-lg:hidden">oldest {daysBetween(row.oldest, today)} days</small> : null}
    </Link>
  );
}

interface ViewProps {
  /** The page's title and what it says about balances: the new look's own. */
  head: ReactNode;
  rows: CustomerBalance[];
  today: string;
  search: ReactNode;
  /** By name, or who owes most first. */
  order: ReactNode;
  pager: ReactNode;
  openNew: boolean;
}

const ClassicParty = lazy(() => import('./classic-party'));

/**
 * Durga's Party Master where Classic shows (specs/durga-party-plan.md), else the new look's list.
 * The server draws the new look; on a Classic PC `look-new-only` keeps it hidden from the first
 * paint, so it never flashes before the Party Master. If Classic cannot load, the new look opens.
 */
export function CustomersView(props: ViewProps) {
  const classic = useSyncExternalStore(onLookChange, classicNow, () => false);
  const newLook = <NewLookCustomers {...props} />;
  if (!classic) return <div className="look-new-only">{newLook}</div>;
  return (
    <LoadOrElse fallback={newLook}>
      <Suspense fallback={<p className="text-muted" role="status">Opening…</p>}>
        <ClassicParty />
      </Suspense>
    </LoadOrElse>
  );
}

function NewLookCustomers({ head, rows, today, search, order, pager, openNew }: ViewProps) {
  const [editing, setEditing] = useState<Customer | 'new' | null>(openNew ? 'new' : null);
  const [problem, setProblem] = useState<string | null>(null);
  useAltN(() => setEditing('new'));
  /**
   * The form opens on the whole customer: a row of the list has no party code, mobile or contact
   * (customer_balances), and a form that showed them empty would clear them on Save.
   */
  async function open(id: string): Promise<void> {
    setProblem(null);
    const reply = await api<Customer>(`/api/customers/${id}`);
    if (reply.ok) setEditing(reply.data);
    else setProblem(reply.message);
  }
  return (
    <>
      {head}
      {problem ? <div className="mb-4"><Notice tone="warn">{problem}</Notice></div> : null}
      {editing ? <CustomerForm key={editing === 'new' ? 'new' : editing.id} customer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      <section className="card overflow-hidden p-0" aria-label="Customers">
        <div className="flex flex-wrap gap-2 p-3">
          <div className="flex min-w-60 flex-1">{search}</div>
          {order}
          <button className="btn btn-primary" type="button" onClick={() => setEditing('new')}><Icon name="plus" />New customer<kbd className="kbd" data-alt-n>Alt N</kbd></button>
        </div>
        <div className="relative overflow-x-auto">
        <table className="grid-table">
          <thead className="max-lg:sr-only"><tr><th>Customer</th><th>GSTIN</th><th className="num">Bills to collect</th><th className="num">Late</th><th className="num">Balance</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={row.is_active ? '' : 'opacity-60'}>
                <td>
                  <span className="flex items-center gap-3">
                    <span className="face max-side:hidden" aria-hidden>{initials(row.name)}</span>
                    <span className="min-w-0">
                      <button type="button" className="row-link wrap-anywhere" onClick={() => void open(row.id)}>{row.name}</button>
                      <small className="block text-[13px] text-muted">
                        {[row.phone, row.is_active ? null : 'not in use'].filter(Boolean).join(' · ')}
                        <span className="max-lg:hidden">{row.phone ? ' · ' : ''}{stateLabel(row.state_code)} · {row.credit_days} days credit</span>
                        <span className="block lg:hidden">{row.gstin ?? 'No GSTIN'}</span>
                      </small>
                    </span>
                  </span>
                </td>
                <td className="whitespace-nowrap max-lg:hidden">{row.gstin ?? <span className="text-muted">No GSTIN</span>}{row.is_sez ? <span className="ml-2 rounded-[2px] border border-line-2 px-1 text-sm">SEZ</span> : null}</td>
                <td className="num whitespace-nowrap max-lg:hidden">{row.bills === 0 ? <span className="text-muted">—</span> : <Link href={`/invoices?customer=${row.id}&show=open`} prefetch={false} className="row-link font-normal">{row.bills} bill{row.bills === 1 ? '' : 's'}</Link>}</td>
                <td className="num whitespace-nowrap max-lg:hidden">{decimalToPaise(row.overdue) === 0 ? <span className="text-muted">—</span> : <b className="font-semibold text-warn">{rupees(row.overdue)}</b>}</td>
                <td className="num max-lg:text-right"><Balance row={row} today={today} /></td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-muted">No customers here yet.</td></tr> : null}
          </tbody>
        </table>
        </div>
        {pager}
      </section>
    </>
  );
}

function CustomerForm({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const router = useRouter();
  const [gstin, setGstin] = useState(customer?.gstin ?? '');
  const [state, setState] = useState(customer?.state_code ?? '33');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const gstinProblem =
    gstin === '' ? null
    : gstin.length < 15 ? (gstin.length === 0 ? null : `${15 - gstin.length} more characters`)
    : !isValidGstin(gstin) ? 'Not a valid GSTIN: check each character'
    : null;

  async function finish(result: Promise<{ ok: boolean; message?: string }>): Promise<void> {
    setBusy(true);
    const outcome = await result;
    setBusy(false);
    if (!outcome.ok) return setError(outcome.message ?? 'Could not save');
    onClose();
    router.refresh();
  }

  function save(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string): string => String(form.get(name) ?? '');
    // Every box the form shows is sent: an empty one clears it; an empty code asks the database for one.
    const body = {
      name: text('name'), gstin, phone: text('phone'), state_code: state, is_sez: form.has('is_sez'),
      credit_days: Number(text('credit_days')), address: text('address'), opening_balance: text('opening_balance') || '0', is_active: form.has('is_active'),
      party_code: text('party_code').trim().toUpperCase(), mobile: text('mobile'), email: text('email'), contact_person: text('contact_person'),
      contact_mobile: text('contact_mobile'), gst_date: text('gst_date'),
    };
    void finish(customer ? api(`/api/customers/${customer.id}`, 'PUT', body) : api('/api/customers', 'POST', body));
  }

  function remove(): void {
    if (!customer || !window.confirm(`Delete ${customer.name}? Customers with bills cannot be deleted.`)) return;
    void finish(api(`/api/customers/${customer.id}`, 'DELETE'));
  }

  return (
    <form onSubmit={save} onKeyDown={enterAdvances} className="card mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={customer ? 'Edit customer' : 'New customer'}>
      <Field label="Party code" hint={customer ? undefined : 'Left empty: given on save, like K001'}>
        <input className="field uppercase" name="party_code" defaultValue={customer?.party_code ?? ''} maxLength={5} autoComplete="off" />
      </Field>
      <Field label="Name" className="xl:col-span-2"><input className="field" name="name" defaultValue={customer?.name} required maxLength={120} autoFocus /></Field>
      <Field label="GSTIN" error={gstinProblem} hint={gstin.length === 15 ? 'Correct' : 'Leave empty if there is none'}>
        <input
          className="field uppercase"
          value={gstin}
          maxLength={15}
          autoComplete="off"
          aria-invalid={gstinProblem !== null}
          onChange={(event) => {
            const value = event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
            setGstin(value);
            const code = value.slice(0, 2);
            if (code in GST_STATES) setState(code);
          }}
        />
      </Field>
      <Field label="State">
        <select className="field" value={state} onChange={(event) => setState(event.target.value)}>
          {Object.entries(GST_STATES).map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}
        </select>
      </Field>
      <Field label="GST date"><input className="field" name="gst_date" type="date" defaultValue={customer?.gst_date ?? ''} /></Field>
      <Field label="Phone"><input className="field" name="phone" type="tel" defaultValue={customer?.phone ?? ''} /></Field>
      <Field label="Mobile"><input className="field" name="mobile" type="tel" defaultValue={customer?.mobile ?? ''} /></Field>
      <Field label="E-mail"><input className="field" name="email" inputMode="email" autoComplete="off" maxLength={120} defaultValue={customer?.email ?? ''} /></Field>
      <Field label="Credit days"><input className="field" name="credit_days" type="number" min={0} max={365} defaultValue={customer?.credit_days ?? 30} required /></Field>
      <Field label="Opening balance ₹" hint="Minus if we owe them"><input className="field num" name="opening_balance" inputMode="decimal" defaultValue={customer?.opening_balance ?? '0'} /></Field>
      <div className="flex flex-col justify-center gap-2">
        <label className="flex items-center gap-2"><input className="size-5" type="checkbox" name="is_sez" defaultChecked={customer?.is_sez} /> SEZ unit (IGST)</label>
        <label className="flex items-center gap-2"><input className="size-5" type="checkbox" name="is_active" defaultChecked={customer?.is_active ?? true} /> In use</label>
      </div>
      <Field label="Contact person"><input className="field" name="contact_person" maxLength={60} defaultValue={customer?.contact_person ?? ''} /></Field>
      <Field label="Their mobile"><input className="field" name="contact_mobile" type="tel" defaultValue={customer?.contact_mobile ?? ''} /></Field>
      <Field label="Address" className="sm:col-span-2 xl:col-span-4"><textarea className="field" name="address" rows={2} maxLength={500} defaultValue={customer?.address ?? ''} /></Field>
      {error ? <div className="sm:col-span-2 xl:col-span-4"><Notice tone="warn">{error}</Notice></div> : null}
      <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
        <button className="btn btn-primary" type="submit" disabled={busy || gstinProblem !== null}>Save customer</button>
        <button className="btn" type="button" onClick={onClose}>Close</button>
        {customer ? <button className="btn ml-auto text-warn" type="button" disabled={busy} onClick={remove}>Delete</button> : null}
      </div>
    </form>
  );
}
