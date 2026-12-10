import { api } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import { VOICE_FAILED, VOICE_IN_PC_APP, desktopBridge } from '@/lib/desktop';
import { onlyStudByCode, searchCustomers, type PricedFor } from '@/lib/master-search';
import { trimZeros } from '@/lib/money';
import type { Customer, StudItem } from '@/lib/schemas/masters';

/**
 * The AI "Fill bill" and the voice, loaded on the first press: the bill screen is at its first-load
 * limit (specs/durga-rate-plan.md, task 3). Moved here from use-bill-editor.ts; what they do and say
 * is unchanged, and the hook keeps the state.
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

function parseNumericRateFromMention(mention: string | null, blocked: boolean): string {
  if (!mention || blocked) return '';
  if (/\bThousand\b/i.test(mention)) return '';
  const m = /\b(\d+(?:\.\d{1,4})?)\b/.exec(mention.replace(/,/g, ''));
  return m?.[1] ? trimZeros(m[1]) : '';
}

/** What a note filled: the change to the bill, and whether it named the customer. */
export type AiFilled =
  | { ok: false; message: string }
  | { ok: true; fill: (old: f.BillForm) => f.BillForm; namesCustomer: boolean; customer: Customer | null; status: string };

/** The bill being filled: its party and its date (null while the date is not a whole date). */
export interface FillingBill {
  customer: Customer | null;
  on: string | null;
}

export async function aiFill(text: string, bill: FillingBill): Promise<AiFilled> {
  const res = await api<ParsedDraftReply>('/api/ai/parse-bill', 'POST', { text });
  if (!res.ok) return { ok: false, message: res.message };
  const parsed = res.data;
  let resolvedCustomer: Customer | null = null;
  if (parsed.customer_id) {
    const cRes = await api<Customer>(`/api/customers/${parsed.customer_id}`);
    if (cRes.ok) resolvedCustomer = cRes.data;
  } else if (parsed.customer_query) {
    const found = await searchCustomers(parsed.customer_query);
    if (found.length === 1) resolvedCustomer = found[0]!.value;
  }
  const hasCustomerInNote = resolvedCustomer !== null || Boolean(parsed.customer_query);
  // 014: products at the buyer's Rate Master rate of the bill's date, as in the product box. A party the
  // note names but nobody finds is not the bill's party: the products' own rates then.
  const buyer = hasCustomerInNote ? resolvedCustomer : bill.customer;
  const priced: PricedFor | null = buyer && bill.on ? { id: buyer.id, on: bill.on } : null;
  const pricedQuery = priced ? `?${new URLSearchParams({ party: priced.id, on: priced.on }).toString()}` : '';

  const builtLines: f.FormLine[] = [];
  for (let idx = 0; idx < parsed.items.length; idx += 1) {
    const item = parsed.items[idx]!;
    let baseLine = f.blankLine(idx + 1, parsed.bill_type);
    let resolvedStud: StudItem | null = null;
    if (item.stud_item_id) {
      const sRes = await api<StudItem>(`/api/stud-items/${item.stud_item_id}${pricedQuery}`);
      if (sRes.ok) resolvedStud = sRes.data;
    } else if (item.item_query.trim() !== '') {
      resolvedStud = await onlyStudByCode(item.item_query, priced);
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

  return {
    ok: true,
    namesCustomer: hasCustomerInNote,
    customer: resolvedCustomer,
    fill: (old) => ({
      ...f.changeType(old, parsed.bill_type),
      customer: hasCustomerInNote ? resolvedCustomer : old.customer,
      customerText: resolvedCustomer?.name ?? parsed.customer_query ?? old.customerText,
      newCustomer: hasCustomerInNote ? null : old.newCustomer,
      dueDate: hasCustomerInNote ? null : old.dueDate,
      // What was said or typed as a note came BY PHONE: Durga's Ref No for it.
      lines: f.withTrailingBlank(builtLines.length > 0 ? builtLines.map((line) => ({ ...line, refNo: 'BY PHONE', refDate: old.today, refFrom: 'hand' })) : old.lines, parsed.bill_type),
      packing: parsed.delivery.packing_charge ? trimZeros(parsed.delivery.packing_charge.amount_inr) : old.packing,
      freight: parsed.delivery.delivery_charge ? trimZeros(parsed.delivery.delivery_charge.amount_inr) : old.freight,
      freightPaidBy: parsed.delivery.freight_paid_by ?? old.freightPaidBy,
      transport: {
        ...old.transport,
        vehicle_no: parsed.delivery.vehicle_no ?? old.transport.vehicle_no,
      },
    }),
    status: parsed.warnings.length > 0 ? 'Filled, but something was not clear. Check every box before you save.' : 'Filled. Check every box before you save.',
  };
}

type Recognizer = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
};

/** Starts listening in Tamil; returns what to say instead when it cannot. */
export function listen(on: { heard: (transcript: string) => void; failed: (say: string) => void; ended: () => void }): string | null {
  // The PC app has no speech service of its own (specs/desktop-app.md, "Voice").
  if (desktopBridge() !== null) return VOICE_IN_PC_APP;
  const speech = window as unknown as { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
  const SpeechCtor = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  if (!SpeechCtor) return 'This browser cannot listen. Type it here instead.';
  const rec = new SpeechCtor();
  rec.lang = 'ta-IN';
  rec.interimResults = false;
  rec.onresult = (ev) => {
    const transcript = ev.results[0]?.[0]?.transcript ?? '';
    if (transcript) on.heard(transcript);
  };
  rec.onerror = () => on.failed(VOICE_FAILED);
  rec.onend = () => on.ended();
  rec.start();
  return null;
}
