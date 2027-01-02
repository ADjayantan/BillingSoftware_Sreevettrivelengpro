'use client';

import { useEffect, useRef } from 'react';
import { ButtonColumn, SAVE_BUTTON } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { cursorTo } from '@/components/classic/focus-later';
import { PartyList } from '@/components/classic/party-list';
import { enterAdvances } from '@/components/enter-advance';
import type { BillForm } from '@/lib/bill-form';
import { SAY, type EntryButton } from '@/lib/entry-mode';
import { Lots } from './bill-parts';
import { InvoiceHead } from './invoice-head';
import { InvoiceItems } from './invoice-items';
import { InvoiceExtras, TaxBox } from './invoice-tax';
import { SavedBill } from './saved-bill';
import { SavedBills } from './saved-bills';
import type { BillEditorState } from './use-bill-editor';
import { useInvoice } from './use-invoice';

/** In Find, before a bill is chosen. */
const NONE_SHOWN: readonly EntryButton[] = ['edit', 'delete', 'print'];

/**
 * Durga's Sales Invoice (specs/durga-invoice-plan.md, specs/durga-order-plan.md): a new bill, or one already made, in
 * the same boxes. How it works is use-invoice.ts's.
 */
export default function ClassicInvoice({ s, onReopen }: {
  s: BillEditorState;
  onReopen: (form: BillForm, error: string) => void;
}) {
  const i = useInvoice(s);
  const { form, mode } = i;
  const question = (
    <ConfirmDialog
      text={i.question?.text ?? null} onYes={() => i.question?.yes()} onNo={() => i.question?.no()}
      field={i.question?.asksWhy ? { label: SAY.whyCancel, value: i.reason, onChange: i.typeReason } : undefined}
    />
  );

  if (s.saved) {
    return (
      <>
        <SavedBill
          tempId={s.form.tempId} engine={s.engine} issued={s.saved.issued} total={s.amounts?.grand_total_paise ?? null} onNew={() => void s.startNew()} onIssued={i.onIssued} savedWords={SAY.saved}
          onRejected={async (message) => {
            await s.engine?.reopen(s.form.tempId);
            onReopen(s.form, message);
          }}
          onFixCustomer={async (customer, message) => {
            await s.engine?.reopen(s.form.tempId);
            onReopen({ ...s.form, customer: null, customerText: customer.name, newCustomer: customer }, message);
          }}
        />
        {question}
      </>
    );
  }

  return (
    <form
      data-billing className="cinv cord csi" aria-label="Sales Invoice Entry" noValidate onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        i.askSave();
      }}
    >
      <div className="cinv-left">
        <InvoiceHead s={s} i={i} />
        <InvoiceItems s={s} i={i} />
      </div>
      {i.showsTax && (
        <div className="cord-foot">
          {form.type === 'job_work' && form.customer && !i.isFound ? <div className="cbox mb-3"><Lots form={form} onChange={s.patchReturn} /></div> : null}
          <TaxBox
            form={form} shut={i.shut} isFound={i.isFound} preview={i.preview} patch={i.patch} setForm={i.setForm} onLast={() => cursorTo(SAVE_BUTTON)}
            extrasOpen={i.extrasOpen} onExtras={i.toggleExtras}
          >
            <InvoiceExtras s={s} i={i} />
          </TaxBox>
        </div>
      )}
      {/* Alt+N is this screen's own; Alt+U is the item's Update while its boxes hold something. */}
      <ButtonColumn
        mode={mode} onPress={i.press} busy={i.busy} cancelled={i.cancelled} skip={mode === 'edit' && i.lineTyped ? ['n', 'u'] : ['n']} without={i.finding ? NONE_SHOWN : undefined}
      />
      {!i.showsTax && (
        <SavedBills q={i.finding ? i.findText : ''} turn={i.listTurn} today={i.today} onOpen={(row) => void i.openBill(row)} />
      )}
      <PartyList picked={form.customer?.id ?? null} onPick={i.pickFromList} />
      {question}
      {s.aiChoice && <FillDialog choice={s.aiChoice} />}
    </form>
  );
}

function FillDialog({ choice }: { choice: NonNullable<BillEditorState['aiChoice']> }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    dialog.querySelector('button')?.focus();
    return () => dialog.close();
  }, []);
  const count = (n: number) => n + (n === 1 ? ' item' : ' items');
  return (
    <dialog ref={box} className="cdialog max-w-md" aria-label="Fill bill" aria-describedby="fill-description"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); choice.choose('cancel'); }}>
      <p id="fill-description">
        <strong>This bill already has {count(choice.existing)}.</strong><br />
        Add {count(choice.incoming)} to the bill or replace the existing items? Adding keeps the bill details unchanged.
      </p>
      <div className="cdialog-btns">
        <button type="button" className="cdialog-btn" onClick={() => choice.choose('cancel')}>Cancel</button>
        <button type="button" className="cdialog-btn" onClick={() => choice.choose('add')}>Add items</button>
        <button type="button" className="cdialog-btn" onClick={() => choice.choose('replace')}>Replace</button>
      </div>
    </dialog>
  );
}
