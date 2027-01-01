import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '@/lib/api-client';
import { autosave } from '@/lib/autosave';
import * as f from '@/lib/bill-form';
import { BILL_SAY } from '@/lib/classic-entry';
import { connection, onConnection } from '@/lib/connection';
import { newCustomerFrom } from '@/lib/customer-form';
import { istClock } from '@/lib/india';
import { openLots, searchStuds, type PricedFor } from '@/lib/master-search';
import type { OfflineEngine } from '@/lib/offline';
import type { Customer } from '@/lib/schemas/masters';
import type { FillChoice } from './ai-fill';

/**
 * Everything a bill being typed knows and does, without how it is drawn: Durga's Sales Invoice
 * (classic-invoice.tsx) draws it (specs/durga-invoice-plan.md; specs/durga-everywhere-plan.md).
 */

interface MarginCheckReply {
  margin_alerts: Array<{ code: 'LOW_MARGIN'; line: number }>;
  warnings: Array<{ code: string; line: number }>;
}

/** The program only warns; the rate stays the owner's to decide. */
const LOW_RATE = 'This rate looks too low for today’s steel rate';

const CLEAR_ASK = 'Clear this bill? It has not been saved.';

/** The AI fill or the voice could not be loaded: a lost connection, or a newer version of the site. */
const NOT_STARTED = 'This could not start. Open the page again: nothing is lost.';

/** Asks a yes-or-no question in the drawing's own way; `yes` runs only on Yes. */
export type Asker = (text: string, yes: () => void) => void;

export interface Issued {
  invoice_id: string;
  invoice_no: string;
  /** Null: only a job-work bill that gives material back has a challan of its own. */
  dc_no: string | null;
}

export interface Opened {
  /** Remounts the editor: a bill refused twice must not keep its first attempt's state. */
  turn: number;
  form: f.BillForm;
  engine: OfflineEngine | null;
  /** When the restored draft was last typed into; null for a new bill. */
  restoredAt: number | null;
  error?: string;
  /** What the screen says first: the bill before this one is saved, with its number. */
  said?: string;
}

export function useBillEditor(opened: Opened, onNew: (type: f.BillType, said?: string) => void) {
  const { engine, restoredAt } = opened;
  const [form, setForm] = useState<f.BillForm>(opened.form);
  const [error, setError] = useState<string | null>(opened.error ?? null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ issued: Issued | null } | null>(null);
  /** The new customer of this bill is, so far, on this device only. */
  const [onlyHere, setOnlyHere] = useState<string | null>(null);
  const [noCompany, setNoCompany] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiChoice, setAiChoice] = useState<{
    existing: number; incoming: number; choose: (mode: FillChoice) => void;
  } | null>(null);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [marginState, setMarginState] = useState<{ sig: string; alerts: Record<number, string> }>({ sig: '', alerts: {} });
  const conn = useSyncExternalStore(onConnection, connection, connection);
  const isOffline = conn === 'offline';
  const lotRequest = useRef(0);
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  });

  // Where the cursor goes next. The drawing moves it after the render, so a box that has just
  // appeared can take it. A new object each time: the same place can be asked for twice.
  const [cursor, setCursor] = useState<{ at: f.Place } | null>(null);
  const putCursor = (at: f.Place): void => setCursor({ at });

  // Every change goes to disk, the first one at once. An emptied form leaves no draft behind.
  const [saver] = useState(() =>
    autosave<f.BillForm>(async (value) => {
      if (!engine) return;
      await (f.isEmptyForm(value) ? engine.deleteDraft(value.tempId) : engine.saveDraft(value));
    }),
  );
  const untouched = useRef(opened.form);
  useEffect(() => {
    if (form !== untouched.current) saver.push(form);
  }, [form, saver]);
  useEffect(() => {
    engine?.setActiveSaver(saver);
    return () => {
      engine?.setActiveSaver(null);
      void saver.flush();
    };
  }, [engine, saver]);

  const patch = (change: Partial<f.BillForm>): void => setForm((old) => ({ ...old, ...change }));
  const patchLine = (key: number, change: (line: f.FormLine) => f.FormLine): void =>
    setForm((old) => ({ ...old, lines: f.withTrailingBlank(old.lines.map((line) => (line.key === key ? change(line) : line)), old.type) }));
  const patchReturn = (lotId: string, change: Partial<f.FormReturn>): void =>
    setForm((old) => ({ ...old, returns: { ...old.returns, [lotId]: { ...f.blankReturn, ...old.returns[lotId], ...change } } }));

  async function loadLots(customer: Customer | null): Promise<void> {
    const ticket = ++lotRequest.current;
    patch({ lots: [], returns: {} });
    if (!customer) return;
    const lots = await openLots(customer.id);
    if (ticket === lotRequest.current) patch({ lots });
  }

  // A restored bill may be days old: take today's tax facts and open lots, keep what was typed.
  const restoredCustomer = restoredAt === null && !opened.error ? null : opened.form.customer;
  useEffect(() => {
    let left = false;
    void (async () => {
      const company = await api<unknown>('/api/company');
      if (!left && company.ok) setNoCompany(company.data === null);
      if (!restoredCustomer) return;
      const [fresh, lots] = await Promise.all([api<Customer>(`/api/customers/${restoredCustomer.id}`), openLots(restoredCustomer.id)]);
      if (left) return;
      setForm((old) => {
        if (old.customer?.id !== restoredCustomer.id) return old;
        const kept = old.lots.filter((lot) => old.returns[lot.id] && !lots.some((now) => now.id === lot.id));
        return { ...old, customer: fresh.ok ? fresh.data : old.customer, lots: [...lots, ...kept] };
      });
    })();
    return () => {
      left = true;
    };
  }, [restoredCustomer]);

  function pickCustomer(customer: Customer): void {
    setOnlyHere(null);
    setForm((old) => f.takeCustomer(old, customer));
    void loadLots(customer);
  }

  /** From the form inside the bill: the cursor goes to what is still missing. */
  function takeNew(customer: Customer, here: boolean): void {
    const next = f.takeCustomer(latest.current, customer);
    pickCustomer(customer);
    setOnlyHere(here ? customer.id : null);
    setError(null);
    putCursor(f.firstUnfinished(next));
  }

  function openNew(typed: string): void {
    setError(null);
    patch({ customer: null, newCustomer: newCustomerFrom(crypto.randomUUID(), typed) });
  }

  /** An empty bill in this one's place; `said`: what the screen says then. */
  async function startNew(said?: string): Promise<void> {
    lotRequest.current += 1;
    await saver.stop();
    if (!saved) await engine?.deleteDraft(form.tempId);
    onNew(form.type, said);
  }

  // "Clear this bill?" is asked in the browser's own box, unless the drawing asks in its own: the
  // Classic screens use Durga's question box (a browser box also stops every key of the page).
  const asker = useRef<Asker | null>(null);
  const askWith = useCallback((ask: Asker | null): void => {
    asker.current = ask;
  }, []);

  function clear(): void {
    if (f.isEmptyForm(form)) return void startNew();
    if (asker.current) asker.current(CLEAR_ASK, () => void startNew());
    else if (window.confirm(CLEAR_ASK)) void startNew();
  }

  // 014: a picked product comes at the party's Rate Master rate of the bill's date; a rate typed on
  // a line stays. Offline, the copy's own rates.
  const day = /^\d{4}-\d{2}-\d{2}$/.test(form.invoiceDate) ? form.invoiceDate : null;
  const buyer: PricedFor | null = form.customer && day ? { id: form.customer.id, on: day } : null;
  const searchGoods = (q: string) => searchStuds(q, buyer);

  const preview = f.previewBill(form);
  const bill = preview.bill ?? null;
  const amounts = bill?.detail.amounts ?? null;
  const needsAddress = 'problem' in preview && preview.place === 'address';

  // Non-blocking margin watchdog: checks confirmed rates on supply lines when online.
  const marginSignature =
    isOffline || form.type !== 'supply'
      ? ''
      : form.lines
          .map((l) => `${l.key}:${l.stud?.id ?? ''}:${l.unit}:${l.rate}`)
          .join('|');
  const marginAlerts = marginState.sig === marginSignature ? marginState.alerts : {};
  useEffect(() => {
    if (!marginSignature) return;
    const candidates = form.lines.map((line, idx) => ({ line, idx })).filter(({ line }) => !f.isBlank(line));
    if (!candidates.some(({ line }) => line.stud && /^\d+(\.\d{1,4})?$/.test(line.rate))) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        const res = await api<MarginCheckReply>('/api/ai/margin-check', 'POST', {
          bill_type: form.type,
          items: candidates.map(({ line }) => ({
            stud_item_id: line.stud?.id ?? null,
            billing_unit: line.unit,
            confirmed_rate: /^\d+(\.\d{1,4})?$/.test(line.rate)
              ? { amount_inr: line.rate, per_unit: line.unit, per_quantity: '1' }
              : null,
          })),
        });
        if (cancelled || !res.ok) return;
        const next: Record<number, string> = {};
        for (const alert of res.data.margin_alerts) {
          const target = candidates[alert.line];
          if (target) next[target.line.key] = LOW_RATE;
        }
        setMarginState({ sig: marginSignature, alerts: next });
      })();
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [marginSignature, form.type, form.lines]);

  // The AI fill and the voice load on the first press (ai-fill.ts): the bill screen is at its limit.
  async function applyAiQuickFill(): Promise<void> {
    const text = aiText.trim();
    if (!text || aiBusy || aiChoice || busy || saved || isOffline) return;
    setAiBusy(true);
    setAiStatus(null);
    try {
      const { aiFill, draftItems } = await import('./ai-fill');
      const filled = await aiFill(text, { customer: form.customer, on: day });
      if (!filled.ok) return void setAiStatus(filled.message);
      const existing = draftItems(form).length;
      const changed = 'The bill changed. Check it and press Fill again.';
      if (latest.current !== form) return void setAiStatus(changed);
      const replacement = filled.fill(form, 'replace');
      if (replacement === form) {
        return void setAiStatus('Check the party and bill type. Your existing items have been kept.');
      }
      const choose = (mode: FillChoice) => {
        setAiChoice(null);
        if (mode === 'cancel') return void setAiStatus('No changes made.');
        if (latest.current !== form) return void setAiStatus(changed);
        setForm(mode === 'add' ? filled.fill(form, 'add') : replacement);
        if (mode === 'replace' && filled.namesCustomer && filled.customer?.id !== form.customer?.id) {
          setOnlyHere(null);
          void loadLots(filled.customer);
        }
        setAiStatus(filled.statusFor(mode === 'add' ? existing : 0));
      };
      if (existing) setAiChoice({ existing, incoming: filled.count, choose });
      else choose('replace');
    } catch {
      setAiStatus(NOT_STARTED);
    } finally {
      setAiBusy(false);
    }
  }

  function startVoiceMic(): void {
    if (isOffline || listening) return;
    // At once, as before the move: a second press while the file loads must not start a second listener.
    setListening(true);
    const stop = (say: string): void => {
      setListening(false);
      setAiStatus(say);
    };
    void import('./ai-fill').then(
      ({ listen }) => {
        const instead = listen({
          heard: (transcript) => setAiText((prev) => (prev ? `${prev} ${transcript}` : transcript)),
          failed: stop,
          ended: () => setListening(false),
        });
        if (instead) stop(instead);
      },
      () => stop(NOT_STARTED),
    );
  }

  /** From Durga's Save, once her question has its Yes (classic-invoice.tsx). */
  async function save(): Promise<void> {
    if (busy || saved) return;
    if (form.newCustomer) {
      setError(BILL_SAY.finishParty);
      return putCursor({ place: 'customer' });
    }
    if ('problem' in preview || !bill) {
      setError('problem' in preview ? preview.problem : 'Check the bill');
      return putCursor(f.firstUnfinished(form));
    }
    setBusy(true);
    setError(null);
    const draft = f.toDraft(form, bill, istClock(new Date()));
    if (engine) {
      try {
        await saver.stop();
        await engine.enqueue({ form, draft, customer: form.customer?.name ?? '', total_paise: bill.detail.amounts.grand_total_paise });
        setSaved({ issued: null });
        void engine.syncNow();
        return;
      } catch {
        // Disk full or store broken: fall through and send it straight away.
      }
    }
    const result = await api<Issued>('/api/invoices/sync', 'POST', draft);
    setBusy(false);
    if (result.ok) setSaved({ issued: result.data });
    else setError(result.message);
  }

  return {
    engine, form, setForm, patch, patchLine, patchReturn, error, setError, busy, saved, said: opened.said ?? null,
    onlyHere, noCompany, aiText, setAiText, aiBusy, aiChoice, aiStatus, listening, isOffline, latest, cursor, putCursor,
    loadLots, pickCustomer, takeNew, openNew, startNew, clear, askWith, preview, bill, amounts,
    needsAddress, marginAlerts, applyAiQuickFill, startVoiceMic, save, searchGoods,
  };
}

export type BillEditorState = ReturnType<typeof useBillEditor>;
