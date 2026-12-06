/**
 * "Money received" on the new look (phones, and PCs not on Classic): a payment from a party, in easy
 * English. The posting is the Classic screen's (payment-screen.ts): the same spreadMoney and the same
 * payload, so the database checks both alike. Only the words differ. Pure.
 */
import type { MoneyPlan } from './billing-math';
import { decimalToPaise, formatInr } from './money';
import { REFERENCE_NEEDED } from './pay-ways';
import { OPENING, PAY_SAY, payCheck, postingSummary, type PayBox, type PayForm, type PayWhy } from './payment-screen';
import type { AdvanceAnswer, PartyDues, ReceiptAnswer } from './schemas/receipts';

export const NEED_NUMBER = 'Type the UTR, cheque or other number. Only cash needs none.';

const WHY: Readonly<Record<PayWhy, string>> = {
  party: 'Pick who paid',
  amount: 'Type the amount, like 1500 or 1500.50',
  date: 'Pick the date',
  future: 'The date cannot be after today',
  reference: NEED_NUMBER,
};

/** What Save needs first, and the box to go back to; null when it may save. */
export function moneyProblem(form: PayForm, dues: PartyDues | null, today: string): { box: PayBox; say: string } | null {
  const check = payCheck(form, dues, today);
  return check && { box: check.box, say: WHY[check.why] };
}

/** Under the amount: what the party owes in all, before its advance. */
export function owesHint(dues: PartyDues): string {
  const due = decimalToPaise(dues.due);
  return due > 0 ? `Owes ${formatInr(due)} in all` : 'Owes nothing now. What comes in is kept as advance.';
}

/** The advance a party has from earlier payments; nothing when it has none. */
export function advanceWords(dues: PartyDues): string {
  const advance = decimalToPaise(dues.advance);
  return advance > 0 ? `Has ${formatInr(advance)} as advance, paid before. It is used first.` : '';
}

/** One line of "Where it goes". */
export interface GoesLine {
  /** 'opening', a bill's id, or 'kept'. */
  key: string;
  label: string;
  amount: string;
  note: string;
}

/** Where a posting puts the money, line by line, then what is owed and kept after it. Nothing while it moves no money. */
export function goesTo(dues: PartyDues, plan: MoneyPlan): { lines: GoesLine[]; foot: string } {
  const summary = postingSummary(dues, plan);
  const lines = summary.items
    .filter((item) => item.adjusted_paise + item.from_advance_paise > 0)
    .map((item): GoesLine => ({
      key: item.key,
      label: item.key === OPENING ? 'Opening balance' : (dues.bills.find((one) => one.id === item.key)?.invoice_no ?? ''),
      amount: formatInr(item.adjusted_paise + item.from_advance_paise),
      note: item.balance_paise === 0 ? 'Paid in full' : `${formatInr(item.balance_paise)} still to pay`,
    }));
  if (summary.kept_paise > 0) lines.push({ key: 'kept', label: 'Kept as advance', amount: formatInr(summary.kept_paise), note: 'Used first on the next bills' });
  if (lines.length === 0) return { lines, foot: '' };
  // The advance after it: this payment's kept part and what older payments still have left.
  const advance = summary.kept_paise + summary.advance_left_paise;
  const foot = [
    summary.from_advance_paise > 0 ? `${formatInr(summary.from_advance_paise)} of it comes from the advance paid before` : '',
    `After this, ${dues.customer.name} owes ${formatInr(summary.owed_paise)}${advance > 0 ? ` and has ${formatInr(advance)} as advance` : ''}`,
  ].filter(Boolean).join('. ');
  return { lines, foot: `${foot}.` };
}

export function savedWords(answer: ReceiptAnswer, amountPaise: number, party: string): string {
  const kept = decimalToPaise(answer.kept);
  return `Payment ${answer.receipt_no} is saved: ${formatInr(amountPaise)} from ${party}.${kept > 0 ? ` ${formatInr(kept)} is kept as advance.` : ''}`;
}

export function postedWords(answer: AdvanceAnswer, party: string): string {
  const left = decimalToPaise(answer.advance);
  return `${formatInr(decimalToPaise(answer.used))} of the advance went to what ${party} owed. ${left > 0 ? `${formatInr(left)} is still kept as advance.` : 'No advance is left.'}`;
}

// A customer typed in on this device has no row in the cloud until the queue sends it.
const WAITING = 'This customer is still waiting on this device to be sent. Take the money once it is sent.';

const EASY: Readonly<Record<string, string>> = {
  'Party not found': WAITING,
  'party not found': WAITING,
  // A Save sent again after a lost reply, with something changed: the first one was saved, and the same
  // id keeps refusing, so it can never be saved twice.
  'this payment was already saved with different details': 'This payment was saved already, with what was typed the first time. It is in What came in, below.',
  // The bill page's Undo.
  'only the owner can void a receipt': 'Only the owner can delete a payment.',
  'this payment is already deleted': 'This payment is deleted already.',
  [PAY_SAY.referenceUsed]: 'This number is on another payment of this customer already. Check the number.',
  [REFERENCE_NEEDED]: NEED_NUMBER,
  // As the server's check says it, naming the box.
  [`reference: ${REFERENCE_NEEDED}`]: NEED_NUMBER,
  [PAY_SAY.noAdvance]: 'There is no advance left to use.',
  [PAY_SAY.nothingDue]: 'Nothing is owed now.',
  [PAY_SAY.billsChanged]: 'Something changed for this customer just now. Look at what is owed, then save again.',
};

/** The database says some of Durga's sentences (013); the new look says them in easy English. */
export const easyWords = (message: string): string => EASY[message] ?? message;
