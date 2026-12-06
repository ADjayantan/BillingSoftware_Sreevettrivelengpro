// "Money received" on the new look (specs/durga-payment-plan.md, task 6): a payment from a party in
// easy English. The posting is the Classic screen's (payment-screen.ts); only the words differ.
// Practice names only; every figure counted by hand.
import { describe, expect, it } from 'vitest';
import { NEED_NUMBER, advanceWords, easyWords, goesTo, moneyProblem, owesHint, postedWords, savedWords } from '@/lib/money-in';
import { REFERENCE_NEEDED } from '@/lib/pay-ways';
import { OPENING, PAY_SAY, postingOf, typedPlan, type PayForm } from '@/lib/payment-screen';
import type { PartyDues } from '@/lib/schemas/receipts';

const TODAY = '2026-12-05';
const PARTY = '99999999-9999-4999-8999-999999999999';
const BILL_1 = '11111111-1111-4111-8111-111111111111';
const BILL_16 = '16161616-1616-4161-8161-161616161616';
const REC_3 = '33333333-3333-4333-8333-333333333333';
const NAME = 'Murugan Engineering Works';

type Bill = PartyDues['bills'][number];
const bill = (id: string, invoice_no: string, invoice_date: string, grand_total: string, amount_paid: string, due: string): Bill =>
  ({ id, invoice_no, invoice_date, bill_type: 'supply', grand_total, amount_paid, due });
const dues = (over: Partial<PartyDues> = {}): PartyDues => ({
  customer: { id: PARTY, name: NAME, party_code: 'M001' },
  opening: { amount: '0.00', cleared: '0.00', due: '0.00' },
  bills: [], leftovers: [], advance: '0.00', due: '0.00', ...over,
});

// 12,000.00 owed from before the software, and two bills: 5,440.00 and 8,000.00 still to pay.
const OWES = dues({
  opening: { amount: '12000.00', cleared: '0.00', due: '12000.00' },
  bills: [bill(BILL_1, 'INV/26-27/0001', '2026-11-05', '9440.00', '4000.00', '5440.00'), bill(BILL_16, 'INV/26-27/0016', '2026-12-04', '8000.00', '0.00', '8000.00')],
  due: '25440.00',
});
// 11,381.36 kept from Payment 0003, and one bill of 8,000.00.
const KEPT = dues({
  opening: { amount: '12000.00', cleared: '12000.00', due: '0.00' },
  bills: [bill(BILL_16, 'INV/26-27/0016', '2026-12-04', '8000.00', '0.00', '8000.00')],
  leftovers: [{ receipt_id: REC_3, receipt_no: 'REC/26-27/0003', received_on: '2026-12-02', left: '11381.36' }],
  advance: '11381.36',
  due: '8000.00',
});

const WAITING = 'This customer is still waiting on this device to be sent. Take the money once it is sent.';

const form = (over: Partial<PayForm> = {}): PayForm => ({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', amount: '500', date: TODAY, mode: 'upi', reference: 'UTR 1', ...over });
const said = (lines: ReturnType<typeof goesTo>['lines']): string[][] => lines.map((line) => [line.label, line.amount, line.note]);

describe('before Save', () => {
  it('says what is missing in easy English, and where the cursor goes', () => {
    expect(moneyProblem(form(), null, TODAY)).toEqual({ box: 'party', say: 'Pick who paid' });
    for (const amount of ['', '0', '0.00', 'abc', '12.345', '-5']) expect(moneyProblem(form({ amount }), OWES, TODAY), amount).toEqual({ box: 'amount', say: 'Type the amount, like 1500 or 1500.50' });
    expect(moneyProblem(form({ date: '' }), OWES, TODAY)).toEqual({ box: 'date', say: 'Pick the date' });
    expect(moneyProblem(form({ date: '2026-12-06' }), OWES, TODAY)).toEqual({ box: 'date', say: 'The date cannot be after today' });
    expect(moneyProblem(form({ reference: '  ' }), OWES, TODAY)).toEqual({ box: 'reference', say: NEED_NUMBER });
    expect(moneyProblem(form(), OWES, TODAY)).toBeNull();
  });

  it('asks for the number in every way but cash', () => {
    for (const mode of ['upi', 'bank_transfer', 'cheque', 'tds', 'other'] as const) expect(moneyProblem(form({ mode, reference: '' }), OWES, TODAY)?.box, mode).toBe('reference');
    expect(moneyProblem(form({ mode: 'cash', reference: '' }), OWES, TODAY)).toBeNull();
    expect(NEED_NUMBER).toBe('Type the UTR, cheque or other number. Only cash needs none.');
  });
});

describe('what is owed', () => {
  it('says what the party owes in all, under the amount', () => {
    expect(owesHint(OWES)).toBe('Owes ₹25,440.00 in all');
    expect(owesHint(dues())).toBe('Owes nothing now. What comes in is kept as advance.');
  });

  it('says the advance the party has, and that it is used first', () => {
    expect(advanceWords(KEPT)).toBe('Has ₹11,381.36 as advance, paid before. It is used first.');
    expect(advanceWords(OWES)).toBe('');
  });
});

describe('where the money goes', () => {
  it('clears the opening balance first, then the bills oldest first, and says what is still owed', () => {
    const { lines, foot } = goesTo(OWES, typedPlan(OWES, '15000'));
    expect(lines).toEqual([
      { key: OPENING, label: 'Opening balance', amount: '₹12,000.00', note: 'Paid in full' },
      { key: BILL_1, label: 'INV/26-27/0001', amount: '₹3,000.00', note: '₹2,440.00 still to pay' },
    ]);
    expect(foot).toBe(`After this, ${NAME} owes ₹10,440.00.`);
  });

  it('keeps what is left over as advance', () => {
    const { lines, foot } = goesTo(OWES, typedPlan(OWES, '30000'));
    expect(said(lines)).toEqual([
      ['Opening balance', '₹12,000.00', 'Paid in full'],
      ['INV/26-27/0001', '₹5,440.00', 'Paid in full'],
      ['INV/26-27/0016', '₹8,000.00', 'Paid in full'],
      ['Kept as advance', '₹4,560.00', 'Used first on the next bills'],
    ]);
    expect(lines.at(-1)?.key).toBe('kept');
    expect(foot).toBe(`After this, ${NAME} owes ₹0.00 and has ₹4,560.00 as advance.`);
  });

  it('uses the advance paid before first, and says so', () => {
    const { lines, foot } = goesTo(KEPT, typedPlan(KEPT, '1000'));
    expect(said(lines)).toEqual([
      ['INV/26-27/0016', '₹8,000.00', 'Paid in full'],
      ['Kept as advance', '₹1,000.00', 'Used first on the next bills'],
    ]);
    expect(foot).toBe(`₹8,000.00 of it comes from the advance paid before. After this, ${NAME} owes ₹0.00 and has ₹4,381.36 as advance.`);
  });

  it('shows what using the advance would do, with no new money', () => {
    const { lines, foot } = goesTo(KEPT, postingOf(KEPT, 0));
    expect(said(lines)).toEqual([['INV/26-27/0016', '₹8,000.00', 'Paid in full']]);
    expect(foot).toBe(`₹8,000.00 of it comes from the advance paid before. After this, ${NAME} owes ₹0.00 and has ₹3,381.36 as advance.`);
  });

  it('is nothing until an amount is typed', () => {
    for (const amount of ['', '0', 'abc']) expect(goesTo(OWES, typedPlan(OWES, amount)), amount).toEqual({ lines: [], foot: '' });
  });
});

describe('after Save', () => {
  const answer = { receipt_id: '44444444-4444-4444-8444-444444444444', receipt_no: 'REC/26-27/0004', kept: '0.00', advance: '0.00', replayed: false };

  it('says the number the database gave, and what was kept', () => {
    expect(savedWords(answer, 1_500_000, NAME)).toBe(`Payment REC/26-27/0004 is saved: ₹15,000.00 from ${NAME}.`);
    expect(savedWords({ ...answer, kept: '4560.00', advance: '4560.00' }, 3_000_000, NAME)).toBe(`Payment REC/26-27/0004 is saved: ₹30,000.00 from ${NAME}. ₹4,560.00 is kept as advance.`);
  });

  it('says what using the advance did', () => {
    expect(postedWords({ used: '8000.00', items: 1, advance: '3381.36' }, NAME)).toBe(`₹8,000.00 of the advance went to what ${NAME} owed. ₹3,381.36 is still kept as advance.`);
    expect(postedWords({ used: '8000.00', items: 1, advance: '0.00' }, NAME)).toBe(`₹8,000.00 of the advance went to what ${NAME} owed. No advance is left.`);
  });
});

describe('the database’s words', () => {
  it('are said in easy English on the new look', () => {
    expect(easyWords(PAY_SAY.referenceUsed)).toBe('This number is on another payment of this customer already. Check the number.');
    expect(easyWords(REFERENCE_NEEDED)).toBe(NEED_NUMBER);
    expect(easyWords(`reference: ${REFERENCE_NEEDED}`)).toBe(NEED_NUMBER); // as the server's check names the box
    expect(easyWords(PAY_SAY.noAdvance)).toBe('There is no advance left to use.');
    expect(easyWords(PAY_SAY.nothingDue)).toBe('Nothing is owed now.');
    expect(easyWords(PAY_SAY.billsChanged)).toBe('Something changed for this customer just now. Look at what is owed, then save again.');
  });

  it('say that a customer still waiting on this device cannot pay yet', () => {
    // The dues route's own 404, and record_receipt's and advance_post's (fn: prefix taken off).
    for (const said of ['Party not found', 'party not found']) expect(easyWords(said), said).toBe(WAITING);
  });

  it('say why a payment cannot be deleted from a bill', () => {
    // void_payment's own refusals, as the bill page's Undo gets them (fn: prefix taken off).
    expect(easyWords('only the owner can void a receipt')).toBe('Only the owner can delete a payment.');
    expect(easyWords('this payment is already deleted')).toBe('This payment is deleted already.');
  });

  it('say that a payment sent again with other details was saved the first time', () => {
    expect(easyWords('this payment was already saved with different details')).toBe('This payment was saved already, with what was typed the first time. It is in What came in, below.');
  });

  it('leave every other sentence as it is', () => {
    expect(easyWords('No internet. Try again when it is back.')).toBe('No internet. Try again when it is back.');
  });
});
