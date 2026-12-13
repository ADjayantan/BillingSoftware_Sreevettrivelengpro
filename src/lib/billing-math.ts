/**
 * The ONLY place money, GST, weights and totals are computed. Pure: no I/O, no clock, no
 * floating point. Values are exact BigInt fractions until one explicit half-up rounding.
 * Contract: tests/billing-math.test.ts (frozen).
 */

export type BillType = 'supply' | 'job_work';
export type BillingUnit = 'pcs' | 'kg';
export type FreightPayer = 'seller' | 'buyer_to_pay';

export interface WeightSpec {
  /** Both null: a product without a size, which has a weight only if somebody measured it. */
  diameter_mm: string | null;
  length_mm: string | null;
  /** A positive measured mass replaces the steel formula; null or omitted selects it. */
  manual_unit_weight_kg?: string | null;
}

export interface InvoiceLine {
  billing_unit: BillingUnit;
  quantity: string;
  /** Selling rate for supply, agreed processing rate for job work. */
  unit_rate_paise: number;
  tax_rate_percent: string;
  /** A charge billed as a line of its own: the discount is not on it. */
  charge?: boolean;
  /** Costing metadata only. Never billed, so never read here. */
  raw_metal_cost_paise?: number;
}

export interface InvoiceInput {
  bill_type: BillType;
  state_code: string;
  lines: InvoiceLine[];
  packing_charge_paise: number;
  delivery_charge_paise: number;
  delivery_taxable: boolean;
  freight_paid_by: FreightPayer;
  /** Durga's Discount %, on the goods. */
  discount_percent?: string;
}

export interface InvoiceAmounts {
  subtotal_paise: number;
  /** Subtotal less the discount, plus seller-billed packing and delivery. */
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  round_off_paise: number;
  grand_total_paise: number;
  /** Charges the buyer pays the third party directly: shown on the DC, never billed. */
  dc_to_pay_paise: number;
}

export interface GstSplit {
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
}

/** The same invoice with its GST attributed to each line, for storage, printing and GSTR-1. */
export interface InvoiceDetail {
  amounts: InvoiceAmounts;
  discount_paise: number;
  /** Parallel to input.lines. Lines plus charges add up to the invoice GST exactly, the lines' discounts to the discount. */
  lines: (GstSplit & { line_total_paise: number; discount_paise: number })[];
  charges: GstSplit;
  /** One entry per numeric GST rate, in order of first appearance. */
  rates: (GstSplit & { tax_rate_percent: string; taxable_paise: number })[];
}

export class BillingMathError extends Error {
  override name = 'BillingMathError';
}

/** A non-negative exact fraction. */
interface Fraction {
  n: bigint;
  d: bigint;
}

const HOME_STATE = '33'; // Tamil Nadu
/** d² / 162.2 × L / 1000 = d² × L / 162200 */
const STEEL_DIVISOR = 162_200n;
const MICRO = 1_000_000n;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

function fail(message: string): never {
  throw new BillingMathError(message);
}

function parseDecimal(value: string, label: string): Fraction {
  // The length cap keeps hostile input from turning into huge BigInt work.
  if (typeof value !== 'string' || value.length > 40 || !/^\d+(\.\d+)?$/.test(value)) {
    fail(`${label} must be a plain non-negative decimal string`);
  }
  const [whole = '', decimals = ''] = value.split('.');
  return { n: BigInt(whole + decimals), d: 10n ** BigInt(decimals.length) };
}

function parsePositive(value: string, label: string): Fraction {
  const parsed = parseDecimal(value, label);
  if (parsed.n === 0n) fail(`${label} must be greater than zero`);
  return parsed;
}

function parsePaise(value: number, label: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) fail(`${label} must be whole, non-negative paise`);
  return BigInt(value);
}

/** Rounds n/d half-up. Both are non-negative here. */
function roundHalfUp(n: bigint, d: bigint): bigint {
  return (2n * n + d) / (2n * d);
}

function toSafeNumber(value: bigint, label: string): number {
  if (value > MAX_SAFE || value < -MAX_SAFE) fail(`${label} is too large to represent exactly`);
  return Number(value);
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

/** Exact kg per piece: never rounded, so lot weights and piece counts do not drift. */
function unitMass(spec: WeightSpec): Fraction {
  const measured = spec.manual_unit_weight_kg ?? null;
  if (spec.diameter_mm === null && spec.length_mm === null && measured !== null) return parsePositive(measured, 'manual_unit_weight_kg');
  const diameter = parsePositive(spec.diameter_mm ?? '', 'diameter_mm');
  const length = parsePositive(spec.length_mm ?? '', 'length_mm');
  if (measured !== null) return parsePositive(measured, 'manual_unit_weight_kg');
  return {
    n: diameter.n * diameter.n * length.n,
    d: diameter.d * diameter.d * length.d * STEEL_DIVISOR,
  };
}

/** Total kg of `pieces` studs, as a fixed six-decimal string. */
export function weightForPieces(spec: WeightSpec, pieces: number): string {
  const mass = unitMass(spec);
  if (!Number.isSafeInteger(pieces) || pieces < 0) fail('piece count must be a whole, non-negative number');
  const micros = roundHalfUp(mass.n * BigInt(pieces) * MICRO, mass.d);
  return `${micros / MICRO}.${(micros % MICRO).toString().padStart(6, '0')}`;
}

/** Complete pieces that fit in `kg`; a partial piece is dropped. */
export function wholePiecesForWeight(spec: WeightSpec, kg: string): number {
  const mass = unitMass(spec);
  const weight = parseDecimal(kg, 'weight');
  return toSafeNumber((weight.n * mass.d) / (weight.d * mass.n), 'piece count');
}

type Extension = Pick<InvoiceLine, 'billing_unit' | 'quantity' | 'unit_rate_paise'>;

function lineExtension(line: Extension, label: string): bigint {
  if (line.billing_unit !== 'pcs' && line.billing_unit !== 'kg') fail(`${label}: unknown billing unit`);
  const quantity = parsePositive(line.quantity, `${label} quantity`);
  if (line.billing_unit === 'pcs' && quantity.n % quantity.d !== 0n) fail(`${label}: pieces must be whole`);
  const rate = parsePaise(line.unit_rate_paise, `${label} rate`);
  return roundHalfUp(quantity.n * rate, quantity.d);
}

/** What one line comes to, before any discount or tax. */
export const linePaise = (line: Extension): number => toSafeNumber(lineExtension(line, 'line'), 'line total');

/** Splits `total` by weight, largest remainder first, so the parts always add up to it. */
function allocate(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0n);
  if (sum === 0n) return weights.map(() => 0n);
  const parts = weights.map((weight) => (total * weight) / sum);
  const byRemainder = weights
    .map((weight, index) => ({ index, remainder: (total * weight) % sum }))
    .sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
  let left = total - parts.reduce((acc, part) => acc + part, 0n);
  for (const { index } of byRemainder) {
    if (left === 0n) break;
    parts[index] = (parts[index] ?? 0n) + 1n;
    left -= 1n;
  }
  return parts;
}

export function calculateInvoice(input: InvoiceInput): InvoiceAmounts {
  return calculateInvoiceDetail(input).amounts;
}

export function calculateInvoiceDetail(input: InvoiceInput): InvoiceDetail {
  if (input.bill_type !== 'supply' && input.bill_type !== 'job_work') fail('unknown bill type');
  if (typeof input.state_code !== 'string' || !/^\d{2}$/.test(input.state_code)) fail('state code must be two digits');
  if (input.freight_paid_by !== 'seller' && input.freight_paid_by !== 'buyer_to_pay') fail('unknown freight payer');
  if (typeof input.delivery_taxable !== 'boolean') fail('delivery_taxable must be true or false');
  if (!Array.isArray(input.lines) || input.lines.length === 0) fail('an invoice needs at least one line');

  // Tax is rounded per numeric GST rate, so '18' and '18.00' must share a bucket.
  const buckets = new Map<string, { rate: Fraction; label: string; base: bigint; members: number[] }>();
  const extensions = input.lines.map((line, index) => lineExtension(line, `line ${index + 1}`));
  const subtotal = extensions.reduce((sum, extension) => sum + extension, 0n);
  // Once, on the goods together; then shared out over them.
  const goods = extensions.map((extension, i) => (input.lines[i]?.charge ? 0n : extension));
  const off = parseDecimal(input.discount_percent ?? '0', 'discount');
  if (off.n >= 100n * off.d) fail('discount must be less than 100%');
  const discount = roundHalfUp(goods.reduce((sum, value) => sum + value, 0n) * off.n, off.d * 100n);
  const discounts = allocate(discount, goods);
  const taxed = extensions.map((extension, i) => extension - (discounts[i] ?? 0n));
  input.lines.forEach((line, index) => {
    const label = `line ${index + 1}`;
    const base = taxed[index] ?? 0n;
    const rate = parseDecimal(line.tax_rate_percent, `${label} GST rate`);
    if (rate.n > 100n * rate.d) fail(`${label}: GST rate cannot exceed 100%`);
    const divisor = gcd(rate.n, rate.d);
    const key = `${rate.n / divisor}/${rate.d / divisor}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.base += base;
      bucket.members.push(index);
    } else {
      buckets.set(key, { rate, label: line.tax_rate_percent, base, members: [index] });
    }
  });

  const packing = parsePaise(input.packing_charge_paise, 'packing charge');
  const delivery = parsePaise(input.delivery_charge_paise, 'delivery charge');
  const charges = packing + delivery;
  const billedCharges = input.freight_paid_by === 'seller' ? charges : 0n;
  if (billedCharges > 0n) {
    // Packing is always part of the value of supply (CGST s.15(2)(c)); the flag covers delivery.
    if (delivery > 0n && !input.delivery_taxable) {
      fail('untaxed delivery must be billed as an explicitly classified line');
    }
    const [only, ...others] = buckets.values();
    if (only === undefined || others.length > 0) {
      fail('on a mixed-rate invoice, bill packing and delivery as explicitly classified lines');
    }
    only.base += billedCharges;
  }

  let halfTax = 0n; // CGST, and equally SGST
  let igst = 0n;
  const intraState = input.state_code === HOME_STATE;
  const lineTax = extensions.map(() => 0n); // per head: the CGST half, or the IGST
  let chargeTax = 0n;
  const split = (head: bigint): GstSplit => ({
    cgst_paise: intraState ? toSafeNumber(head, 'CGST') : 0,
    sgst_paise: intraState ? toSafeNumber(head, 'SGST') : 0,
    igst_paise: intraState ? 0 : toSafeNumber(head, 'IGST'),
  });
  const rates: InvoiceDetail['rates'] = [];
  for (const { rate, label, base, members } of buckets.values()) {
    const head = roundHalfUp(base * rate.n, rate.d * (intraState ? 200n : 100n));
    if (intraState) halfTax += head;
    else igst += head;
    // billedCharges is only ever non-zero when there is a single bucket.
    const parts = allocate(head, [...members.map((i) => taxed[i] ?? 0n), billedCharges]);
    members.forEach((i, at) => {
      lineTax[i] = parts[at] ?? 0n;
    });
    chargeTax += parts[members.length] ?? 0n;
    rates.push({ tax_rate_percent: label, taxable_paise: toSafeNumber(base, 'taxable value'), ...split(head) });
  }

  const taxable = subtotal - discount + billedCharges;
  const exactTotal = taxable + 2n * halfTax + igst;
  const grandTotal = roundHalfUp(exactTotal, 100n) * 100n;

  const amounts: InvoiceAmounts = {
    subtotal_paise: toSafeNumber(subtotal, 'subtotal'),
    taxable_value_paise: toSafeNumber(taxable, 'taxable value'),
    cgst_paise: toSafeNumber(halfTax, 'CGST'),
    sgst_paise: toSafeNumber(halfTax, 'SGST'),
    igst_paise: toSafeNumber(igst, 'IGST'),
    round_off_paise: toSafeNumber(grandTotal - exactTotal, 'round-off'),
    grand_total_paise: toSafeNumber(grandTotal, 'grand total'),
    dc_to_pay_paise: toSafeNumber(input.freight_paid_by === 'buyer_to_pay' ? charges : 0n, 'DC to-pay amount'),
  };
  return {
    amounts,
    discount_paise: toSafeNumber(discount, 'discount'),
    lines: extensions.map((extension, i) => ({
      line_total_paise: toSafeNumber(extension, 'line total'),
      discount_paise: toSafeNumber(discounts[i] ?? 0n, 'discount'),
      ...split(lineTax[i] ?? 0n),
    })),
    charges: split(chargeTax),
    rates,
  };
}

// ---- Summaries of issued figures (no new tax is computed) ---------------------

export interface IssuedLine extends GstSplit {
  tax_rate_percent: string;
  line_total_paise: number;
}

export interface RateSummary extends GstSplit {
  /** Canonical rate, e.g. '18' or '2.5'. */
  tax_rate_percent: string;
  taxable_paise: number;
}

/**
 * Groups an issued invoice by GST rate for the tax table. Header charges exist only on a
 * single-rate bill, so they join its one bucket.
 */
export function summarizeRates(
  lines: readonly IssuedLine[],
  charges: GstSplit & { taxable_paise: number },
): { rates: RateSummary[]; taxable_paise: number } {
  const rates = new Map<string, RateSummary>();
  const add = (rate: string, part: GstSplit, taxable: number): void => {
    const row = rates.get(rate) ?? { tax_rate_percent: rate, taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, igst_paise: 0 };
    row.taxable_paise += taxable;
    row.cgst_paise += part.cgst_paise;
    row.sgst_paise += part.sgst_paise;
    row.igst_paise += part.igst_paise;
    rates.set(rate, row);
  };
  for (const line of lines) {
    const rate = parseDecimal(line.tax_rate_percent, 'GST rate');
    const [whole = '0', decimals = ''] = line.tax_rate_percent.split('.');
    const kept = decimals.replace(/0+$/, '');
    add(rate.n === 0n ? '0' : kept ? `${whole}.${kept}` : whole, line, line.line_total_paise);
  }
  if (charges.taxable_paise > 0) {
    const [only] = rates.keys();
    if (only === undefined || rates.size > 1) fail('header charges need a single GST rate');
    add(only, charges, charges.taxable_paise);
  }
  const rows = [...rates.values()];
  return { rates: rows, taxable_paise: rows.reduce((sum, row) => sum + row.taxable_paise, 0) };
}

export function outstandingPaise(grandTotalPaise: number, amountPaidPaise: number): number {
  return grandTotalPaise - amountPaidPaise;
}

export function sumPaise(values: readonly number[]): number {
  return toSafeNumber(values.reduce((sum, value) => sum + BigInt(value), 0n), 'sum');
}

/** Match the six decimal places in order, DC and invoice lines before displaying any quantity. */
function quantitySum(values: readonly string[]): bigint {
  return values.reduce((sum, value) => {
    const { n, d } = parseDecimal(value, 'quantity');
    if (d > MICRO) fail('quantity has more than six decimal places');
    return sum + n * (MICRO / d);
  }, 0n);
}

export function sumQuantity(values: readonly string[]): string {
  return plainDecimal(quantitySum(values), 6);
}

export function pendingQuantity(quantity: string, taken: readonly string[]): string {
  const left = quantitySum([quantity]) - quantitySum(taken);
  if (left < 0n) fail('More goods were taken than the original quantity');
  return plainDecimal(left, 6);
}

/** Adds kg strings exactly, to three decimals. */
export function sumKg(values: readonly string[]): string {
  const grams = values.reduce((sum, value) => {
    const parsed = parseDecimal(value, 'weight');
    return sum + roundHalfUp(parsed.n * 1000n, parsed.d);
  }, 0n);
  return `${grams / 1000n}.${(grams % 1000n).toString().padStart(3, '0')}`;
}

export interface LotBalance {
  /** Signed kg, three decimals: negative when more went back than came in. */
  balance_kg: string;
  /** Within 1% of inward either way, so the lot closes without a reason. */
  within_tolerance: boolean;
  /** Over-returned by more than 1%: the database refuses it. */
  over_returned: boolean;
}

/** What stays in the customer's lot after a return and its scrap are posted. */
export function lotBalance(lot: { inward: string; outward: string; scrap: string }, returned: string, scrap: string): LotBalance {
  const grams = (value: string, label: string): bigint => {
    const parsed = parseDecimal(value, label);
    return roundHalfUp(parsed.n * 1000n, parsed.d);
  };
  const inward = grams(lot.inward, 'inward weight');
  const left =
    inward - grams(lot.outward, 'outward weight') - grams(lot.scrap, 'scrap weight') - grams(returned, 'returned weight') - grams(scrap, 'scrap now');
  const size = left < 0n ? -left : left;
  const within = size * 100n <= inward;
  return {
    balance_kg: `${left < 0n ? '-' : ''}${size / 1000n}.${(size % 1000n).toString().padStart(3, '0')}`,
    within_tolerance: within,
    over_returned: left < 0n && !within,
  };
}

/** One thing a party owes: the opening balance still owed, or one bill. */
export interface DueItem {
  key: string;
  due_paise: number;
}

/** What is left of one older payment of the party. */
export interface MoneySource {
  key: string;
  left_paise: number;
}

export interface MoneyUse {
  due: string;
  /** An older payment's key, or NEW_MONEY. */
  source: string;
  paise: number;
}

export interface MoneyPlan {
  uses: MoneyUse[];
  /** What the new money did not place: kept as the party's advance. */
  kept_paise: number;
}

/** The source of the money that comes with this payment. */
export const NEW_MONEY = 'new';

// What spreadMoney and summarizePosting refuse can only come from a mistake in the code that calls them,
// so two short sentences say it all: a due item or a payment named twice (an older payment named as the
// new money too), and a posting that names what it was not given or takes more than there is. Short on
// purpose: the bundler keeps this file whole, so the bill screen carries these words too, and its first
// load is at the 170 KB of CLAUDE.md.
const OWN_KEYS = 'a key used twice';
const MISFIT = 'a posting that does not fit';

/**
 * Where a payment's money goes, exactly as the database posts it (private.plan_party_money, 013): each
 * due item, in the order given, takes all it can from each source in turn, the older payments' leftovers
 * in the order given first, the new money last. What the new money does not place is kept.
 */
export function spreadMoney(dues: readonly DueItem[], sources: readonly MoneySource[], newPaise: number): MoneyPlan {
  const keys = new Set<string>();
  const owed = dues.map((item) => {
    if (keys.has(item.key)) fail(OWN_KEYS);
    keys.add(item.key);
    return { key: item.key, need: parsePaise(item.due_paise, 'amount due') };
  });
  const money = sources.map((source) => {
    if (source.key === NEW_MONEY) fail(OWN_KEYS); // the new money's key
    return { key: source.key, left: parsePaise(source.left_paise, 'money left') };
  });
  const fresh = { key: NEW_MONEY, left: parsePaise(newPaise, 'new money') };
  money.push(fresh);

  const uses: MoneyUse[] = [];
  let at = 0;
  for (const item of owed) {
    for (let from = money[at]; item.need > 0n && from; from = money[at]) {
      const take = item.need < from.left ? item.need : from.left;
      if (take > 0n) {
        uses.push({ due: item.key, source: from.key, paise: toSafeNumber(take, 'money used') });
        item.need -= take;
        from.left -= take;
      }
      if (from.left === 0n) at += 1;
    }
  }
  return { uses, kept_paise: toSafeNumber(fresh.left, 'money kept') };
}

/** One due item after a posting: what it got from the new money and from older payments, and what it still owes. */
export interface PostedItem {
  key: string;
  due_paise: number;
  adjusted_paise: number;
  from_advance_paise: number;
  balance_paise: number;
}

export interface PostingSummary {
  /** Every due item, in the order given, whether it got money or not. */
  items: PostedItem[];
  placed_paise: number;
  /** The part of placed_paise that older payments' leftovers gave. */
  from_advance_paise: number;
  kept_paise: number;
  /** What is left of the older payments after the posting; the new money's kept part is not in it. */
  advance_left_paise: number;
  /** What is still owed after the posting. */
  owed_paise: number;
}

/**
 * The figures of a posting, as the payment screen shows them (src/lib/payment-screen.ts). Refuses a
 * posting that names a due item or an older payment it was not given, or that takes more than either has.
 */
export function summarizePosting(dues: readonly DueItem[], sources: readonly MoneySource[], plan: MoneyPlan): PostingSummary {
  const items = new Map(dues.map((item) => [item.key, { key: item.key, due: parsePaise(item.due_paise, 'amount due'), adjusted: 0n, fromAdvance: 0n }]));
  const left = new Map(sources.map((source) => [source.key, parsePaise(source.left_paise, 'money left')]));
  if (items.size !== dues.length || left.size !== sources.length) fail(OWN_KEYS);
  const kept = parsePaise(plan.kept_paise, 'money kept');
  for (const use of plan.uses) {
    const item = items.get(use.due) ?? fail(MISFIT);
    const paise = parsePaise(use.paise, 'money used');
    if (use.source === NEW_MONEY) {
      item.adjusted += paise;
    } else {
      const there = left.get(use.source) ?? fail(MISFIT);
      if (paise > there) fail(MISFIT);
      left.set(use.source, there - paise);
      item.fromAdvance += paise;
    }
    if (item.adjusted + item.fromAdvance > item.due) fail(MISFIT);
  }

  const posted = [...items.values()];
  const sum = (values: bigint[]): bigint => values.reduce((total, value) => total + value, 0n);
  const placed = sum(posted.map((item) => item.adjusted + item.fromAdvance));
  return {
    items: posted.map((item) => ({
      key: item.key,
      due_paise: toSafeNumber(item.due, 'amount due'),
      adjusted_paise: toSafeNumber(item.adjusted, 'money used'),
      from_advance_paise: toSafeNumber(item.fromAdvance, 'money used'),
      balance_paise: toSafeNumber(item.due - item.adjusted - item.fromAdvance, 'balance'),
    })),
    placed_paise: toSafeNumber(placed, 'money used'),
    from_advance_paise: toSafeNumber(sum(posted.map((item) => item.fromAdvance)), 'money used'),
    kept_paise: toSafeNumber(kept, 'money kept'),
    advance_left_paise: toSafeNumber(sum([...left.values()]), 'money left'),
    owed_paise: toSafeNumber(sum(posted.map((item) => item.due - item.adjusted - item.fromAdvance)), 'amount owed'),
  };
}

/** What Durga's Rate Master holds for a party's rate: decimal strings, "0" for an empty box. */
export interface RateTerms {
  rate: string;
  discount_percent: string;
  cgst_percent: string;
  sgst_percent: string;
  igst_percent: string;
  /** Per unit, in rupees. */
  packing: string;
  transport: string;
}

export interface RateNet {
  discount_paise: number;
  /** The rate less the discount: what a bill line takes. */
  bill_rate_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  round_off_paise: number;
  /** Net Rate / Unit: a whole rupee. */
  net_paise: number;
}

/**
 * A party's rate as the Rate Master works it out (specs/durga-rate-plan.md): the discount off the rate,
 * each tax on what is left, both to the paisa; packing and transport added after the taxes; the sum
 * to the whole rupee. A discount has 2 decimals and a tax % 3, as half of a GST % of 0.25 is 0.125.
 */
export function rateNet(terms: RateTerms): RateNet {
  const exact = (value: string, label: string, scale: bigint): bigint => {
    const { n, d } = parseDecimal(value, label);
    if ((n * scale) % d !== 0n) fail(`${label} has too many decimals`);
    return (n * scale) / d;
  };
  // A percent in units of 1/scale %; `below` is the first value refused.
  const share = (paise: bigint, value: string, label: string, scale: bigint, below: bigint): bigint => {
    const units = exact(value, label, scale);
    if (units >= below) fail(`${label} is too high`);
    return roundHalfUp(paise * units, scale * 100n);
  };
  const bill0 = exact(terms.rate, 'rate', 100n);
  const discount = share(bill0, terms.discount_percent, 'discount', 100n, 10_000n);
  const bill = bill0 - discount;
  if (bill <= 0n) fail('rate must be greater than zero');
  const tax = (value: string, label: string): bigint => share(bill, value, label, 1000n, 100_001n);
  const [cgst, sgst, igst] = [tax(terms.cgst_percent, 'CGST'), tax(terms.sgst_percent, 'SGST'), tax(terms.igst_percent, 'IGST')];
  const gross = bill + cgst + sgst + igst + exact(terms.packing, 'packing', 100n) + exact(terms.transport, 'transport', 100n);
  const net = roundHalfUp(gross, 100n) * 100n;
  const paise = (value: bigint): number => toSafeNumber(value, 'rate');
  return {
    discount_paise: paise(discount),
    bill_rate_paise: paise(bill),
    cgst_paise: paise(cgst),
    sgst_paise: paise(sgst),
    igst_paise: paise(igst),
    round_off_paise: paise(net - gross),
    net_paise: paise(net),
  };
}

/** num / 10^places as a plain decimal, without trailing zeros. */
function plainDecimal(num: bigint, places: number): string {
  const digits = num.toString().padStart(places + 1, '0');
  const cut = digits.length - places;
  return places === 0 ? digits : `${digits.slice(0, cut)}.${digits.slice(cut)}`.replace(/\.?0+$/, '');
}
const placesOf = ({ d }: Fraction): number => d.toString().length - 1;

/** The tax % of an item for a party: half CGST and half SGST in Tamil Nadu, else IGST (an SEZ unit is '97'). */
export function splitGst(gst_percent: string, state_code: string): { cgst: string; sgst: string; igst: string } {
  const percent = parseDecimal(gst_percent, 'GST %');
  if (state_code !== HOME_STATE) return { cgst: '0', sgst: '0', igst: plainDecimal(percent.n, placesOf(percent)) };
  const half = plainDecimal(5n * percent.n, placesOf(percent) + 1);
  return { cgst: half, sgst: half, igst: '0' };
}

/** What a box typed by a person comes to; null while it is nothing that can be worked out. */
function orNothing<T>(work: () => T): T | null {
  try {
    return work();
  } catch (error) {
    if (error instanceof BillingMathError) return null;
    throw error;
  }
}

/** The GST % whose half, CGST or SGST, is typed in Durga's tax box. */
export const gstOfHalf = (percent: string): string | null =>
  orNothing(() => {
    const half = parseDecimal(percent, 'tax %');
    return plainDecimal(2n * half.n, placesOf(half));
  });

/** Durga's Rate Generation: rupees for each mm of a stud's length, less a discount, as a rate in paise. */
export const rateOfLength = (typed: { rate: string; length_mm: string; discount_percent: string }): number | null =>
  orNothing(() => {
    const rate = parsePositive(typed.rate, 'rate');
    const length = parsePositive(typed.length_mm, 'length');
    const discount = parseDecimal(typed.discount_percent, 'discount');
    const left = 100n * discount.d - discount.n;
    // (100 − discount) / 100 of a rupee is 100 − discount paise.
    const paise = left <= 0n ? 0n : roundHalfUp(rate.n * length.n * left, rate.d * length.d * discount.d);
    return paise === 0n ? null : toSafeNumber(paise, 'rate');
  });
