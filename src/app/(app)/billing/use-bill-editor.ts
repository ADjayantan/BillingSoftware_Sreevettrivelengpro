import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useAltN } from '@/components/use-alt-n';
import { api } from '@/lib/api-client';
import { autosave } from '@/lib/autosave';
import { distinctRates } from '@/lib/bill-draft';
import * as f from '@/lib/bill-form';
import { connection, onConnection } from '@/lib/connection';
import { newCustomerFrom } from '@/lib/customer-form';
import { VOICE_FAILED, VOICE_IN_PC_APP, desktopBridge } from '@/lib/desktop';
import { onlyStudByCode, openLots, searchCustomers } from '@/lib/master-search';
import { trimZeros } from '@/lib/money';
import type { OfflineEngine } from '@/lib/offline';
import type { CustomerGlance } from '@/lib/schemas/home';
import type { Customer, StudItem } from '@/lib/schemas/masters';

/**
 * Everything a bill being typed knows and does, without how it is drawn: the new look
 * (screen.tsx) and the Classic look (classic-invoice.tsx) both draw from it, so a bill is the
 * same bill in either (specs/durga-invoice-plan.md, task 1). Moved here from BillEditor unchanged.
 */

interface ParsedDraftReply {
  bill_type: f.BillType;
  customer_query: string | null;
  customer_id: string | null;
  items: Array<{
    item_query: string;
    stud_item_id: string | null;
    quantity: string | null;
    billing_unit: 'pcs' | 'kg' | null;
    rate_mention: string | null;
  }>;
  party_dc_no: string | null;
  delivery: {
    transport_mention: string | null;
    vehicle_no: string | null;
    freight_paid_by: 'seller' | 'buyer_to_pay' | null;
    delivery_charge: { mention: string; amount_inr: string } | null;
    packing_charge: { mention: string; amount_inr: string } | null;
  };
  warnings: Array<{ code: string; path: string }>;
}

interface MarginCheckReply {
  margin_alerts: Array<{ code: 'LOW_MARGIN'; line: number }>;
  warnings: Array<{ code: string; line: number }>;
}

function parseNumericRateFromMention(mention: string | null, blocked: boolean): string {
  if (!mention || blocked) return '';
  if (/\bThousand\b/i.test(mention)) return '';
  const m = /\b(\d+(?:\.\d{1,4})?)\b/.exec(mention.replace(/,/g, ''));
  return m?.[1] ? trimZeros(m[1]) : '';
}

/** The program only warns; the rate stays the owner's to decide. */
const LOW_RATE = 'This rate looks too low for today’s steel rate';

const CLEAR_ASK = 'Clear this bill? It has not been saved.';

/** Asks a yes-or-no question in the drawing's own way; `yes` runs only on Yes. */
export type Asker = (text: string, yes: () => void) => void;

export interface Issued {
  invoice_id: string;
  invoice_no: string;
  dc_no: string;
}

export interface Opened {
  /** Remounts the editor: a bill refused twice must not keep its first attempt's state. */
  turn: number;
  form: f.BillForm;
  engine: OfflineEngine | null;
  /** When the restored draft was last typed into; null for a new bill. */
  restoredAt: number | null;
  error?: string;
}

export function useBillEditor(opened: Opened, onNew: (type: f.BillType) => void) {
  const { engine, restoredAt } = opened;
  const [form, setForm] = useState<f.BillForm>(opened.form);
  const [error, setError] = useState<string | null>(opened.error ?? null);
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState(restoredAt !== null);
  const [saved, setSaved] = useState<{ issued: Issued | null } | null>(null);
  /** The new customer of this bill is, so far, on this device only. */
  const [onlyHere, setOnlyHere] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [noCompany, setNoCompany] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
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

  async function startNew(): Promise<void> {
    lotRequest.current += 1;
    await saver.stop();
    if (!saved) await engine?.deleteDraft(form.tempId);
    onNew(form.type);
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

  useAltN(() => (saved ? void startNew() : clear()));

  // What this customer owes and bought last: a help, asked for beside the bill and never waited for.
  const asked = form.customer && onlyHere !== form.customer.id && !isOffline ? `${form.customer.id}?type=${form.type}` : null;
  const [seen, setSeen] = useState<{ of: string; glance: CustomerGlance } | null>(null);
  const glance = seen !== null && seen.of === asked ? seen.glance : null;
  useEffect(() => {
    if (asked === null) return;
    let left = false;
    void api<CustomerGlance>(`/api/customers/${asked.replace('?', '/glance?')}`).then((reply) => {
      if (!left && reply.ok) setSeen({ of: asked, glance: reply.data });
    });
    return () => {
      left = true;
    };
  }, [asked]);

  function sameAgain(): void {
    const last = glance?.last;
    if (!last) return;
    const next = f.repeatGoods(latest.current, last.lines);
    setForm(next);
    putCursor(f.firstUnfinished(next).place === 'line' ? f.firstUnfinished(next) : { place: 'line', key: next.lines[0]?.key ?? 1, box: 'quantity' });
  }

  const preview = f.previewBill(form);
  const bill = preview.bill ?? null;
  const amounts = bill?.detail.amounts ?? null;
  const typedLines = form.lines.filter((line) => !f.isBlank(line));
  const mixedRates = distinctRates(typedLines.filter((line) => line.gst !== '').map((line) => ({ gst_rate: line.gst })));
  const buyerPays = form.freightPaidBy === 'buyer_to_pay';
  const needsAddress = 'problem' in preview && preview.place === 'address';
  const showMore = moreOpen || f.hasDispatchDetails(form);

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

  async function applyAiQuickFill(): Promise<void> {
    const text = aiText.trim();
    if (!text || aiBusy || isOffline) return;
    setAiBusy(true);
    setAiStatus(null);
    const res = await api<ParsedDraftReply>('/api/ai/parse-bill', 'POST', { text });
    if (!res.ok) {
      setAiBusy(false);
      setAiStatus(res.message);
      return;
    }
    const parsed = res.data;
    let resolvedCustomer: Customer | null = null;
    if (parsed.customer_id) {
      const cRes = await api<Customer>(`/api/customers/${parsed.customer_id}`);
      if (cRes.ok) resolvedCustomer = cRes.data;
    } else if (parsed.customer_query) {
      const found = await searchCustomers(parsed.customer_query);
      if (found.length === 1) resolvedCustomer = found[0]!.value;
    }

    const builtLines: f.FormLine[] = [];
    for (let idx = 0; idx < parsed.items.length; idx += 1) {
      const item = parsed.items[idx]!;
      let baseLine = f.blankLine(idx + 1, parsed.bill_type);
      let resolvedStud: StudItem | null = null;
      if (item.stud_item_id) {
        const sRes = await api<StudItem>(`/api/stud-items/${item.stud_item_id}`);
        if (sRes.ok) resolvedStud = sRes.data;
      } else if (item.item_query) {
        resolvedStud = await onlyStudByCode(item.item_query);
      }
      if (resolvedStud) {
        baseLine = f.pickStud(baseLine, resolvedStud, parsed.bill_type);
      } else {
        baseLine = { ...baseLine, text: item.item_query };
      }
      if (item.billing_unit) {
        baseLine = f.changeUnit(baseLine, item.billing_unit, parsed.bill_type);
      }
      const rateBlocked = parsed.warnings.some(
        (w) =>
          w.path === `items[${idx}].rate_mention` &&
          (w.code === 'RATE_AMBIGUOUS' || w.code === 'RATE_MISSING' || w.code === 'RATE_UNIT_MISMATCH'),
      );
      const parsedRate = parseNumericRateFromMention(item.rate_mention, rateBlocked);
      baseLine = {
        ...baseLine,
        quantity: item.quantity ?? '',
        rate: parsedRate || baseLine.rate,
      };
      builtLines.push(baseLine);
    }

    const hasCustomerInNote = resolvedCustomer !== null || Boolean(parsed.customer_query);
    if (hasCustomerInNote) setOnlyHere(null);
    setForm((old) => ({
      ...f.changeType(old, parsed.bill_type),
      customer: hasCustomerInNote ? resolvedCustomer : old.customer,
      customerText: resolvedCustomer?.name ?? parsed.customer_query ?? old.customerText,
      newCustomer: hasCustomerInNote ? null : old.newCustomer,
      dueDate: hasCustomerInNote ? null : old.dueDate,
      lines: f.withTrailingBlank(builtLines.length > 0 ? builtLines : old.lines, parsed.bill_type),
      packing: parsed.delivery.packing_charge ? trimZeros(parsed.delivery.packing_charge.amount_inr) : old.packing,
      freight: parsed.delivery.delivery_charge ? trimZeros(parsed.delivery.delivery_charge.amount_inr) : old.freight,
      freightPaidBy: parsed.delivery.freight_paid_by ?? old.freightPaidBy,
      transport: {
        ...old.transport,
        vehicle_no: parsed.delivery.vehicle_no ?? old.transport.vehicle_no,
      },
    }));
    if (hasCustomerInNote) void loadLots(resolvedCustomer);
    setAiBusy(false);
    setAiStatus(parsed.warnings.length > 0 ? 'Filled, but something was not clear. Check every box before you save.' : 'Filled. Check every box before you save.');
  }

  function startVoiceMic(): void {
    if (isOffline || listening) return;
    // The PC app has no speech service of its own (specs/desktop-app.md, "Voice").
    if (desktopBridge() !== null) {
      setAiStatus(VOICE_IN_PC_APP);
      return;
    }
    const SpeechCtor = (
      window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
        };
      }
    ).SpeechRecognition ??
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
            onerror: (() => void) | null;
            onend: (() => void) | null;
            start: () => void;
          };
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setAiStatus('This browser cannot listen. Type it here instead.');
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = 'ta-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript ?? '';
      if (transcript) setAiText((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => {
      setListening(false);
      setAiStatus(VOICE_FAILED);
    };
    rec.onend = () => setListening(false);
    rec.start();
  }

  /** From the form's submit (new look) or the Save button after its question (Classic). */
  async function save(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    if (busy || saved) return;
    if (form.newCustomer) {
      setError('Finish the new customer first: Save and use in this bill');
      return putCursor({ place: 'customer' });
    }
    if ('problem' in preview || !bill) {
      setError('problem' in preview ? preview.problem : 'Check the bill');
      return putCursor(f.firstUnfinished(form));
    }
    setBusy(true);
    setError(null);
    const draft = f.toDraft(form, bill);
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
    engine, restoredAt, form, setForm, patch, patchLine, patchReturn, error, setError, busy, restored, setRestored, saved,
    onlyHere, setMoreOpen, noCompany, aiText, setAiText, aiBusy, aiStatus, listening, isOffline, latest, cursor, putCursor,
    loadLots, pickCustomer, takeNew, openNew, startNew, clear, askWith, glance, sameAgain, preview, bill, amounts, typedLines,
    mixedRates, buyerPays, needsAddress, showMore, marginAlerts, applyAiQuickFill, startVoiceMic, save,
  };
}

export type BillEditorState = ReturnType<typeof useBillEditor>;
