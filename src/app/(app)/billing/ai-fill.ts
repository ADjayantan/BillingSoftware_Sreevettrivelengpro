import { api } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import { billCodeMentions } from '@/lib/bill-item-code';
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

// null means no price was spoken (use the agreed rate). Empty means the owner must enter it.
function spokenRate(mention: string | null, unit: 'pcs' | 'kg', unsafe: boolean): string | null {
  if (unsafe) return '';
  if (!mention?.trim()) return null;
  const words = mention.toLowerCase().trim();
  const perKg = /\b(?:(?:kilo|kg)(?:-ku| rate)|per\s+(?:kg|kilo))\b|\/\s*(?:kg|kilo)\b/.test(words);
  const perPiece = /\b(?:piece(?:-ku| rate)|oru piece|each|per\s+(?:pieces?|pcs?))\b|\/\s*(?:pcs?|pieces?)\b/.test(words);
  if ((unit === 'pcs' ? perKg : perPiece) || /\b(?:thousand|to|or|between)\b|[-−]\s*\d/.test(words)) return '';
  // Only remove separators inside valid thousands groups. Never take the first number of a range.
  const price = words.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const numbers = price.match(/\d+(?:\.\d+)?/g) ?? [];
  if (/\b(?:paisa|paise|kaasu)\b/.test(price)) {
    const parts = /(?:\b(\d+)\s*(?:rupees?|rs\.?|rooba)\s*(?:and\s+)?)?\b(\d{1,2})\s*(?:paise|paisa|kaasu)\b/.exec(price);
    if (!parts || numbers.length !== (parts[1] === undefined ? 1 : 2)) return '';
    return trimZeros((parts[1] ?? '0') + '.' + parts[2]!.padStart(2, '0'));
  }
  const number = numbers[0];
  if (numbers.length !== 1 || !number || !/^\d+(?:\.\d{1,4})?$/.test(number) || /(?:^|[^\d])\.\d/.test(price)) return '';
  return trimZeros(number);
}

export type FillChoice = 'add' | 'replace' | 'cancel';

/** Ignore the automatically supplied empty row, but keep work in progress, including a code alone. */
export function draftItems(form: f.BillForm): f.FormLine[] {
  return form.lines.filter((line) => !f.isBlank(line) || line.code.trim() || line.source ||
    line.refFrom === 'hand' || line.gstFrom === 'hand' || line.stud);
}

/** What a note filled: the change to the bill, and whether it named the customer. */
export type AiFilled =
  | { ok: false; message: string }
  | {
      ok: true;
      fill: (old: f.BillForm, choice?: FillChoice) => f.BillForm;
      count: number;
      namesCustomer: boolean;
      customer: Customer | null;
      status: string;
      statusFor: (offset: number) => string;
    };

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

  const typedCodes = new Set(billCodeMentions(text).map(({ code }) => code));
  const builtLines: f.FormLine[] = [];
  const checkRates: number[] = [];
  let unresolved = false;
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
    // The item may have been deactivated since parsing. A manual code must still match the note.
    if (resolvedStud) {
      const code = item.item_query.trim().toUpperCase();
      const exact = resolvedStud.sku_code === code && typedCodes.has(code);
      if (!resolvedStud.is_active || (resolvedStud.diameter_mm === null && !exact)) resolvedStud = null;
    }
    if (resolvedStud) {
      baseLine = f.pickStud(baseLine, resolvedStud, parsed.bill_type);
    } else {
      unresolved = true;
      baseLine = { ...baseLine, text: item.item_query };
    }
    if (item.billing_unit) {
      baseLine = f.changeUnit(baseLine, item.billing_unit, parsed.bill_type);
    }
    const rateBlocked = parsed.warnings.some(
      (w) =>
        w.path === `items[${idx}].rate_mention` &&
        (w.code === 'RATE_AMBIGUOUS' || w.code === 'RATE_UNIT_MISMATCH' || (w.code === 'RATE_MISSING' && !!item.rate_mention)),
    );
    const parsedRate = spokenRate(item.rate_mention, baseLine.unit, rateBlocked);
    if (parsedRate === '') checkRates.push(idx + 1);
    baseLine = {
      ...baseLine,
      quantity: item.quantity ?? '',
      rate: parsedRate ?? baseLine.rate,
    };
    builtLines.push(baseLine);
  }

  function statusFor(offset: number): string {
    if (checkRates.length) {
      const list = checkRates.map((n) => n + offset).join(', ');
      return (checkRates.length === 1 ? 'Line ' : 'Lines ') + list + ' — check the unit and enter the rate. Check all lines before saving.';
    }
    return unresolved || parsed.warnings.length > 0
      ? 'Filled, but something was not clear. Check every box before you save.'
      : 'Filled. Check every box before you save.';
  }

  return {
    ok: true,
    count: builtLines.length,
    namesCustomer: hasCustomerInNote,
    customer: resolvedCustomer,
    status: statusFor(0),
    statusFor,
    fill: (old, choice) => {
      const previous = draftItems(old);
      if (!builtLines.length || choice === 'cancel' || (previous.length && !choice)) return old;
      // Never put another party's prices on existing goods or change the type of an order/DC.
      if (previous.length && (old.type !== parsed.bill_type ||
        (hasCustomerInNote && (!resolvedCustomer || resolvedCustomer.id !== old.customer?.id)))) return old;

      const start = previous.length ? Math.max(...old.lines.map((line) => line.key)) : 0;
      const added = builtLines.map((line, idx) => ({
        ...line, key: start + idx + 1, refNo: 'BY PHONE', refDate: old.today, refFrom: 'hand' as const,
      }));
      if (choice === 'add') {
        return { ...old, lines: f.withTrailingBlank([...previous, ...added], old.type) };
      }
      return {
        ...f.changeType(old, parsed.bill_type),
        customer: hasCustomerInNote ? resolvedCustomer : old.customer,
        customerText: resolvedCustomer?.name ?? parsed.customer_query ?? old.customerText,
        newCustomer: hasCustomerInNote ? null : old.newCustomer,
        dueDate: hasCustomerInNote && resolvedCustomer?.id !== old.customer?.id ? null : old.dueDate,
        lines: f.withTrailingBlank(added, parsed.bill_type),
        packing: parsed.delivery.packing_charge ? trimZeros(parsed.delivery.packing_charge.amount_inr) : old.packing,
        freight: parsed.delivery.delivery_charge ? trimZeros(parsed.delivery.delivery_charge.amount_inr) : old.freight,
        freightPaidBy: parsed.delivery.freight_paid_by ?? old.freightPaidBy,
        transport: { ...old.transport, vehicle_no: parsed.delivery.vehicle_no ?? old.transport.vehicle_no },
      };
    },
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
