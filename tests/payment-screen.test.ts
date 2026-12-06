// Durga's Payment Entry on the Classic look (specs/durga-payment-plan.md, task 4): what the screen
// finds, shows and sends. The figures are those of the approved pictures (5 Dec 2026); practice names only.
import { describe, expect, it } from 'vitest';
import { NEW_MONEY } from '@/lib/billing-math';
import { PAY_WAYS, REFERENCE_NEEDED } from '@/lib/pay-ways';
import {
  OPENING, PAY_MODES, PAY_SAY, advancePostProblem, advanceSource, deleteAsk, dueItems, foundRows, gridRows, modeLabel,
  payFoot, payListCells, payNumberOf, payProblem, paymentFound, paymentLookup, postedAsShown, postingOf, receiptPayload, saidSaved, shownOf, typedPlan,
  type PayForm, type PayRow,
} from '@/lib/payment-screen';
import type { PartyDues, ReceiptFound, ReceiptListRow } from '@/lib/schemas/receipts';

const TODAY = '2026-12-05';
const PARTY = '99999999-9999-4999-8999-999999999999';
const CLIENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BILL_1 = '11111111-1111-4111-8111-111111111111';
const BILL_5 = '55555555-5555-4555-8555-555555555555';
const BILL_14 = '14141414-1414-4141-8141-141414141414';
const BILL_16 = '16161616-1616-4161-8161-161616161616';
const REC_1 = '10101010-1010-4101-8101-101010101010';
const REC_3 = '33333333-3333-4333-8333-333333333333';

type Bill = PartyDues['bills'][number];
const bill = (id: string, invoice_no: string, invoice_date: string, grand_total: string, amount_paid: string, due: string, bill_type: Bill['bill_type'] = 'supply'): Bill =>
  ({ id, invoice_no, invoice_date, bill_type, grand_total, amount_paid, due });

const dues = (over: Partial<PartyDues> = {}): PartyDues => ({
  customer: { id: PARTY, name: 'Murugan Engineering Works', party_code: 'M001' },
  opening: { amount: '0.00', cleared: '0.00', due: '0.00' },
  bills: [], leftovers: [], advance: '0.00', due: '0.00', ...over,
});

// Picture 1: what the party owed before the payment of 50,000.00 on 2 Dec.
const BEFORE = dues({
  opening: { amount: '12000.00', cleared: '0.00', due: '12000.00' },
  bills: [
    bill(BILL_1, 'INV/26-27/0001', '2026-11-05', '9440.00', '4000.00', '5440.00'),
    bill(BILL_5, 'INV/26-27/0005', '2026-11-05', '6195.00', '0.00', '6195.00', 'job_work'),
    bill(BILL_14, 'INV/26-27/0014', '2026-12-01', '14983.64', '0.00', '14983.64'),
  ],
  due: '38618.64',
});

// Picture 2: three days later, a new bill, and the advance kept from Payment No. 0003.
const LATER = dues({
  opening: { amount: '12000.00', cleared: '12000.00', due: '0.00' },
  bills: [bill(BILL_16, 'INV/26-27/0016', '2026-12-04', '8000.00', '0.00', '8000.00')],
  leftovers: [{ receipt_id: REC_3, receipt_no: 'REC/26-27/0003', received_on: '2026-12-02', left: '11381.36' }],
  advance: '11381.36',
  due: '8000.00',
});

// An older payment's 300.00 is left over, and 1,000.00 more comes in for a bill of 1,000.00.
const MIXED = dues({
  bills: [bill(BILL_16, 'INV/26-27/0016', '2026-12-04', '1000.00', '0.00', '1000.00')],
  leftovers: [{ receipt_id: REC_1, receipt_no: 'REC/26-27/0001', received_on: '2026-11-28', left: '300.00' }],
  advance: '300.00',
  due: '1000.00',
});

const cells = (rows: readonly PayRow[]): string[][] => rows.map((row) => [row.type, row.no, row.date, row.amount, row.before, row.adjusted, row.advance, row.balance]);

describe('Payment No.', () => {
  it('is a number of this financial year, or one written out in full', () => {
    expect(payNumberOf('3', TODAY)).toBe('REC/26-27/0003');
    expect(payNumberOf(' 0003 ', TODAY)).toBe('REC/26-27/0003');
    expect(payNumberOf('rec/25-26/12', TODAY)).toBe('REC/25-26/0012');
    expect(payNumberOf('3', '2027-04-02')).toBe('REC/27-28/0003');
    expect(payNumberOf('123456', TODAY)).toBe('REC/26-27/123456');
  });

  it('is nothing else', () => {
    for (const typed of ['', '0', 'INV/26-27/0003', 'DC/26-27/0003', 'Murugan', '1234567', '-3', '3.5']) expect(payNumberOf(typed, TODAY)).toBeNull();
  });

  it('is said the way Durga says it after Save', () => {
    expect(saidSaved('REC/26-27/0003', TODAY)).toBe('Payment Entry Saved successfully. Payment No. 0003');
    expect(saidSaved('REC/25-26/0009', TODAY)).toBe('Payment Entry Saved successfully. Payment No. 25-26/0009');
  });
});

describe('Find', () => {
  const row = (receipt_no: string): { receipt_no: string } => ({ receipt_no });

  it('opens the payment of a number, else says there is none', () => {
    const rows = [row('REC/26-27/0013'), row('REC/26-27/0003')];
    expect(paymentLookup('3', rows, TODAY)).toEqual({ open: rows[1] });
    expect(paymentLookup('REC/26-27/0013', rows, TODAY)).toEqual({ open: rows[0] });
    expect(paymentLookup('4', rows, TODAY)).toEqual({ list: '4', say: 'No payment has this number' });
  });

  it('opens the only payment found by words, else lists them', () => {
    expect(paymentLookup(' utr 9 ', [row('REC/26-27/0002')], TODAY)).toEqual({ open: row('REC/26-27/0002') });
    expect(paymentLookup('murugan', [row('REC/26-27/0002'), row('REC/26-27/0001')], TODAY)).toEqual({ list: 'murugan', say: null });
    expect(paymentLookup('nobody', [], TODAY)).toEqual({ list: 'nobody', say: 'No payment found' });
  });
});

describe('the posting shown before Save', () => {
  it('owes the opening balance first, then the bills as the database lists them', () => {
    expect(dueItems(BEFORE)).toEqual([
      { key: OPENING, due_paise: 1_200_000 },
      { key: BILL_1, due_paise: 544_000 },
      { key: BILL_5, due_paise: 619_500 },
      { key: BILL_14, due_paise: 1_498_364 },
    ]);
    expect(dueItems(LATER)).toEqual([{ key: BILL_16, due_paise: 800_000 }]);
  });

  it('draws picture 1: the opening balance and three bills cleared, the rest kept', () => {
    const plan = postingOf(BEFORE, 5_000_000);
    expect(cells(gridRows(BEFORE, plan, false))).toEqual([
      ['OPENING', 'Opening balance', '', '12,000.00', '0.00', '12,000.00', '', '0.00'],
      ['REGULAR', 'INV/26-27/0001', '05-11-2026', '9,440.00', '4,000.00', '5,440.00', '', '0.00'],
      ['LABOUR', 'INV/26-27/0005', '05-11-2026', '6,195.00', '0.00', '6,195.00', '', '0.00'],
      ['REGULAR', 'INV/26-27/0014', '01-12-2026', '14,983.64', '0.00', '14,983.64', '', '0.00'],
      ['ADVANCE', 'For the next bills', '', '', '', '11,381.36', '', ''],
    ]);
    expect(payFoot(BEFORE, plan, false)).toBe('Opening balance and 3 bills cleared · Used 38,618.64 · Kept as advance 11,381.36 · Murugan Engineering Works owes 0.00');
    expect(shownOf(plan)).toEqual({
      lines: [
        { due: OPENING, from_advance: '0.00', adjusted: '12000.00' },
        { due: BILL_1, from_advance: '0.00', adjusted: '5440.00' },
        { due: BILL_5, from_advance: '0.00', adjusted: '6195.00' },
        { due: BILL_14, from_advance: '0.00', adjusted: '14983.64' },
      ],
      kept: '11381.36',
    });
  });

  it('draws picture 2: Advance Post pays the new bill from the advance', () => {
    const plan = postingOf(LATER, 0);
    expect(cells(gridRows(LATER, plan, true))).toEqual([
      ['REGULAR', 'INV/26-27/0016', '04-12-2026', '8,000.00', '0.00', '', '8,000.00', '0.00'],
      ['ADVANCE', 'Left for the next bills', '', '', '', '3,381.36', '', ''],
    ]);
    expect(payFoot(LATER, plan, true)).toBe('1 bill paid from the advance · Advance left 3,381.36 · Murugan Engineering Works owes 0.00');
    expect(advanceSource(LATER, plan, TODAY)).toBe('From the advance of Payment No. 0003');
    expect(shownOf(plan)).toEqual({ lines: [{ due: BILL_16, from_advance: '8000.00', adjusted: '0.00' }], kept: '0.00' });
  });

  it('uses what is left of older payments before the new money', () => {
    const plan = postingOf(MIXED, 100_000);
    expect(plan.uses).toEqual([{ due: BILL_16, source: REC_1, paise: 30_000 }, { due: BILL_16, source: NEW_MONEY, paise: 70_000 }]);
    expect(cells(gridRows(MIXED, plan, false))).toEqual([
      ['REGULAR', 'INV/26-27/0016', '04-12-2026', '1,000.00', '0.00', '700.00', '300.00', '0.00'],
      ['ADVANCE', 'For the next bills', '', '', '', '300.00', '', ''],
    ]);
    expect(payFoot(MIXED, plan, false)).toBe('1 bill cleared · Used 1,000.00 (300.00 from the advance) · Kept as advance 300.00 · Murugan Engineering Works owes 0.00');
    expect(shownOf(plan)).toEqual({ lines: [{ due: BILL_16, from_advance: '300.00', adjusted: '700.00' }], kept: '300.00' });
  });

  it('stops where the money stops, and says which item it paid in part', () => {
    const plan = postingOf(BEFORE, 2_000_000);
    expect(cells(gridRows(BEFORE, plan, false))).toEqual([
      ['OPENING', 'Opening balance', '', '12,000.00', '0.00', '12,000.00', '', '0.00'],
      ['REGULAR', 'INV/26-27/0001', '05-11-2026', '9,440.00', '4,000.00', '5,440.00', '', '0.00'],
      ['LABOUR', 'INV/26-27/0005', '05-11-2026', '6,195.00', '0.00', '2,560.00', '', '3,635.00'],
      ['REGULAR', 'INV/26-27/0014', '01-12-2026', '14,983.64', '0.00', '', '', '14,983.64'],
    ]);
    expect(payFoot(BEFORE, plan, false)).toBe('Opening balance and 1 bill cleared, INV/26-27/0005 part paid · Used 20,000.00 · Murugan Engineering Works owes 18,618.64');
    const opening = postingOf(BEFORE, 500_000);
    expect(payFoot(BEFORE, opening, false)).toBe('Opening balance part paid · Used 5,000.00 · Murugan Engineering Works owes 33,618.64');
    const short = dues({ ...LATER, advance: '5000.00', leftovers: [{ receipt_id: REC_3, receipt_no: 'REC/26-27/0003', received_on: '2026-12-02', left: '5000.00' }] });
    expect(payFoot(short, postingOf(short, 0), true)).toBe('INV/26-27/0016 part paid from the advance · Advance left 0.00 · Murugan Engineering Works owes 3,000.00');
  });

  it('shows every item due while nothing is typed', () => {
    const plan = postingOf(BEFORE, 0);
    expect(cells(gridRows(BEFORE, plan, false)).map((row) => [row[5], row[7]])).toEqual([['', '12,000.00'], ['', '5,440.00'], ['', '6,195.00'], ['', '14,983.64']]);
    expect(payFoot(BEFORE, plan, false)).toBe('Murugan Engineering Works owes 38,618.64');
    expect(shownOf(plan)).toEqual({ lines: [], kept: '0.00' });
  });

  it('uses no older money while no amount is typed: that goes with new money, or by Advance Post', () => {
    for (const typed of ['', '  ', 'abc', '0', '0.00', '12.345', '-5']) expect(typedPlan(LATER, typed)).toEqual({ uses: [], kept_paise: 0 });
    expect(payFoot(LATER, typedPlan(LATER, ''), false)).toBe('Murugan Engineering Works owes 8,000.00');
  });

  it('spreads a typed amount as Save sends it: older money first, then the new', () => {
    expect(typedPlan(LATER, '100')).toEqual(postingOf(LATER, 10_000));
    expect(typedPlan(MIXED, '1000')).toEqual(postingOf(MIXED, 100_000));
    expect(typedPlan(BEFORE, ' 50000 ')).toEqual(postingOf(BEFORE, 5_000_000));
    const form: PayForm = { id: CLIENT, amount: ' 50000 ', date: TODAY, mode: 'cash', reference: '' };
    expect(receiptPayload(form, BEFORE).shown).toEqual(shownOf(typedPlan(BEFORE, form.amount)));
  });

  it('keeps everything when nothing is due', () => {
    const plan = postingOf(dues(), 100_000);
    expect(cells(gridRows(dues(), plan, false))).toEqual([['ADVANCE', 'For the next bills', '', '', '', '1,000.00', '', '']]);
    expect(payFoot(dues(), plan, false)).toBe('Kept as advance 1,000.00 · Murugan Engineering Works owes 0.00');
  });

  it('names every older payment whose advance it used, and none when it used none', () => {
    const two = dues({
      ...LATER,
      leftovers: [
        { receipt_id: REC_1, receipt_no: 'REC/26-27/0001', received_on: '2026-11-28', left: '3000.00' },
        { receipt_id: REC_3, receipt_no: 'REC/26-27/0003', received_on: '2026-12-02', left: '11381.36' },
      ],
      advance: '14381.36',
    });
    expect(advanceSource(two, postingOf(two, 0), TODAY)).toBe('From the advance of Payment No. 0001, 0003');
    expect(advanceSource(BEFORE, postingOf(BEFORE, 5_000_000), TODAY)).toBe('');
  });
});

describe('Advance Post', () => {
  it('needs an advance, and something due', () => {
    expect(advancePostProblem(dues())).toBe('No Advance Payment');
    expect(advancePostProblem(dues({ due: '500.00', bills: LATER.bills }))).toBe('No Advance Payment');
    expect(advancePostProblem(dues({ ...LATER, bills: [], due: '0.00' }))).toBe('Nothing is due');
    expect(advancePostProblem(LATER)).toBeNull();
  });

  it('shows its posting only when the database did exactly that: else another PC changed the party', () => {
    const plan = postingOf(LATER, 0);
    expect(postedAsShown(LATER, plan, { used: '8000.00', items: 1, advance: '3381.36' })).toBe(true);
    expect(postedAsShown(LATER, plan, { used: '7000.00', items: 1, advance: '4381.36' })).toBe(false);
    expect(postedAsShown(LATER, plan, { used: '8000.00', items: 2, advance: '3381.36' })).toBe(false);
    // The same posting, but a payment saved meanwhile left more advance.
    expect(postedAsShown(LATER, plan, { used: '8000.00', items: 1, advance: '4381.36' })).toBe(false);
    const two = dues({ ...BEFORE, leftovers: [{ receipt_id: REC_1, receipt_no: 'REC/26-27/0001', received_on: '2026-11-28', left: '20000.00' }], advance: '20000.00' });
    expect(postedAsShown(two, postingOf(two, 0), { used: '20000.00', items: 3, advance: '0.00' })).toBe(true);
  });
});

describe('before Save', () => {
  const form = (over: Partial<PayForm> = {}): PayForm => ({ id: CLIENT, amount: '50000', date: '2026-12-02', mode: 'bank_transfer', reference: 'UTR 000000000001', ...over });

  it('asks for the party, the amount, the date and the payment’s own number, in that order', () => {
    expect(payProblem(form(), null, TODAY)).toEqual({ box: 'party', say: 'Pick the party first' });
    for (const amount of ['', '0', '0.00', '12.345', 'abc', '-5']) {
      expect(payProblem(form({ amount }), BEFORE, TODAY)).toEqual({ box: 'amount', say: 'Enter the Transaction Amount' });
    }
    expect(payProblem(form({ date: '' }), BEFORE, TODAY)).toEqual({ box: 'date', say: 'Enter the Entry Date' });
    expect(payProblem(form({ date: '2026-12-06' }), BEFORE, TODAY)).toEqual({ box: 'date', say: 'The Entry Date cannot be after today' });
    for (const reference of ['', '   ']) {
      expect(payProblem(form({ mode: 'upi', reference }), BEFORE, TODAY)).toEqual({ box: 'reference', say: REFERENCE_NEEDED });
    }
    expect(payProblem(form({ mode: 'cash', reference: '' }), BEFORE, TODAY)).toBeNull();
    expect(payProblem(form({ date: '2025-04-01' }), BEFORE, TODAY)).toBeNull();
    expect(payProblem(form(), BEFORE, TODAY)).toBeNull();
  });

  it('sends the payment with the posting it showed', () => {
    expect(receiptPayload(form({ reference: '  UTR 000000000001 ' }), BEFORE)).toEqual({
      client_receipt_id: CLIENT,
      customer_id: PARTY,
      amount: '50000.00',
      received_on: '2026-12-02',
      mode: 'bank_transfer',
      reference: 'UTR 000000000001',
      shown: shownOf(postingOf(BEFORE, 5_000_000)),
    });
    expect(receiptPayload(form({ mode: 'cash', reference: ' ', amount: '20000.5' }), BEFORE)).toMatchObject({ amount: '20000.50', reference: null, shown: shownOf(postingOf(BEFORE, 2_000_050)) });
  });
});

describe('a payment found', () => {
  type Use = ReceiptFound['uses'][number];
  const use = (over: Partial<Use>): Use => ({
    invoice_id: null, invoice_no: null, invoice_date: null, bill_type: null, total: '0.00', paid: '0.00', amount: '0.00', from_advance: false, received_on: '2026-12-02', ...over,
  });
  const FOUND: ReceiptFound = {
    id: REC_3, receipt_no: 'REC/26-27/0003', received_on: '2026-12-02', customer_id: PARTY, customer: 'Murugan Engineering Works', party_code: 'M001',
    amount: '50000.00', mode: 'bank_transfer', reference: 'UTR 000000000001', voided: false, voided_at: null, void_reason: null, kept: '3381.36',
    uses: [
      use({ total: '12000.00', paid: '12000.00', amount: '12000.00' }),
      use({ invoice_id: BILL_1, invoice_no: 'INV/26-27/0001', invoice_date: '2026-11-05', bill_type: 'supply', total: '9440.00', paid: '9440.00', amount: '5440.00' }),
      use({ invoice_id: BILL_5, invoice_no: 'INV/26-27/0005', invoice_date: '2026-11-05', bill_type: 'job_work', total: '6195.00', paid: '6195.00', amount: '6195.00' }),
      use({ invoice_id: BILL_14, invoice_no: 'INV/26-27/0014', invoice_date: '2026-12-01', bill_type: 'supply', total: '14983.64', paid: '14983.64', amount: '14983.64' }),
      use({ invoice_id: BILL_16, invoice_no: 'INV/26-27/0016', invoice_date: '2026-12-04', bill_type: 'supply', total: '8000.00', paid: '8000.00', amount: '8000.00', from_advance: true, received_on: TODAY }),
    ],
  };

  it('shows where its money went: at Save, and later from what it left', () => {
    expect(cells(foundRows(FOUND))).toEqual([
      ['OPENING', 'Opening balance', '', '12,000.00', '', '12,000.00', '', '0.00'],
      ['REGULAR', 'INV/26-27/0001', '05-11-2026', '9,440.00', '', '5,440.00', '', '0.00'],
      ['LABOUR', 'INV/26-27/0005', '05-11-2026', '6,195.00', '', '6,195.00', '', '0.00'],
      ['REGULAR', 'INV/26-27/0014', '01-12-2026', '14,983.64', '', '14,983.64', '', '0.00'],
      ['REGULAR', 'INV/26-27/0016', '04-12-2026', '8,000.00', '', '', '8,000.00', '0.00'],
      ['ADVANCE', 'Left for the next bills', '', '', '', '3,381.36', '', ''],
    ]);
  });

  it('gives a bill one row, however its money came', () => {
    const twice: ReceiptFound = {
      ...FOUND,
      kept: '0.00',
      uses: [
        use({ invoice_id: BILL_1, invoice_no: 'INV/26-27/0001', invoice_date: '2026-11-05', bill_type: 'supply', total: '9440.00', paid: '9340.00', amount: '40.00' }),
        use({ invoice_id: BILL_1, invoice_no: 'INV/26-27/0001', invoice_date: '2026-11-05', bill_type: 'supply', total: '9440.00', paid: '9340.00', amount: '60.00', from_advance: true }),
      ],
    };
    expect(cells(foundRows(twice))).toEqual([['REGULAR', 'INV/26-27/0001', '05-11-2026', '9,440.00', '', '40.00', '60.00', '100.00']]);
  });

  it('says what was found, and why a deleted one was deleted', () => {
    expect(paymentFound(FOUND, TODAY)).toBe('Found Payment No. 0003');
    expect(paymentFound({ ...FOUND, voided: true, voided_at: '2026-12-05T10:00:00+05:30', void_reason: 'Entered twice', kept: '0.00' }, TODAY))
      .toBe('Payment No. 0003 was deleted: Entered twice');
  });

  it('asks before Delete, saying what its money comes off', () => {
    expect(deleteAsk(FOUND)).toBe('Are you Sure Delete This Entry. Its money comes off the opening balance and 4 bills');
    expect(deleteAsk({ ...FOUND, uses: FOUND.uses.slice(4) })).toBe('Are you Sure Delete This Entry. Its money comes off 1 bill');
    expect(deleteAsk({ ...FOUND, uses: FOUND.uses.slice(0, 1) })).toBe('Are you Sure Delete This Entry. Its money comes off the opening balance');
    expect(deleteAsk({ ...FOUND, uses: [] })).toBe(PAY_SAY.deleteAsk);
  });
});

describe('Durga’s words', () => {
  it('are hers', () => {
    expect(PAY_SAY).toMatchObject({
      enterNumber: 'Enter Payment No',
      saveAsk: 'Are you Sure To Save',
      saved: 'Payment Entry Saved successfully',
      notSaved: 'Payment Entry Not Saved',
      deleteAsk: 'Are you Sure Delete This Entry',
      deleted: 'Payment Entry Deleted successfully',
      notDeleted: 'Payment Entry Not Deleted',
      posted: 'Payment Advance Post Completed',
      noAdvance: 'No Advance Payment',
    });
  });

  it('says StudFlow’s own plainly where Durga has none', () => {
    // A payment half typed is not lost to a click on the list.
    expect(PAY_SAY.finishNew).toBe('Press Save or Cancel first');
    expect(PAY_SAY.needsInternet).toBe('Payment Entry needs the internet');
  });

  it('name every way money comes, in her capitals', () => {
    expect(PAY_MODES.map(({ label }) => label)).toEqual(['CASH', 'UPI', 'NET BANKING', 'CHEQUE / DD', 'TDS', 'OTHERS']);
    expect(new Set(PAY_MODES.map(({ mode }) => mode))).toEqual(new Set(PAY_WAYS.map(([mode]) => mode)));
    expect(modeLabel('bank_transfer')).toBe('NET BANKING');
    expect(modeLabel('cheque')).toBe('CHEQUE / DD');
  });
});

describe('the payments list', () => {
  it('reads as in the picture', () => {
    const row: ReceiptListRow = {
      id: REC_3, receipt_no: 'REC/26-27/0003', received_on: '2026-12-02', customer_id: PARTY, customer: 'Murugan Engineering Works', party_code: 'M001',
      amount: '50000.00', mode: 'bank_transfer', reference: 'UTR 000000000001', voided: false, kept: '11381.36', opening: true, bills: [],
    };
    expect(payListCells(row, TODAY)).toEqual(['0003', '02-12-2026', 'M001', 'MURUGAN ENGINEERING WORKS', '50,000.00']);
    expect(payListCells({ ...row, party_code: null, receipt_no: 'REC/25-26/0041' }, TODAY)).toEqual(['25-26/0041', '02-12-2026', '', 'MURUGAN ENGINEERING WORKS', '50,000.00']);
  });
});
