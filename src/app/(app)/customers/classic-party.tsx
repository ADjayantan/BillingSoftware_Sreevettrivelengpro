'use client';

import { rememberFind } from '@/lib/find-history';
import { FindInput } from '@/components/find-input';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { focusLater } from '@/components/classic/focus-later';
import { enterAdvances, focusNext } from '@/components/enter-advance';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown, type ApiResult } from '@/lib/api-client';
import { SAY, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import { addParty, gstPartyDraft, verifyForParty } from '@/lib/gst-add';
import { cleanGstin } from '@/lib/customer-form';
import { GST_SAY, gstProblem, type GstFacts } from '@/lib/gst-check';
import { GST_STATES } from '@/lib/india';
import {
  blankParty, isBlankParty, PARTY_SAY, partyBody, partyFound, partyFromCustomer, partyLookup, partyProblem,
  phonesToCheck, refusedBox, samePhoneAsk, samePhoneParty, type PartyBox, type PartyForm,
} from '@/lib/party-form';
import { PARTY_TYPES } from '@/lib/master-options';
import { OfficeLookup, type OfficeQuery } from './office-lookup';
import type { Customer, PinCode } from '@/lib/schemas/masters';
import { GstBar } from './gst-bar';
import { PartyComparison, type Comparison } from './party-comparison';

const STATE_OPTIONS = Object.entries(GST_STATES).map(([code, name]) => [code, code + ' · ' + name] as const);
const TYPE_OPTIONS = PARTY_TYPES.map((type) => [type, type] as const);
const MEMBER_OPTIONS = [['active', 'ACTIVE'], ['off', 'DE-ACTIVE']] as const;

/** Keep the native select focused. In list mode the next Tab moves on instead of just closing a picker. */
function PartySelect<T extends string>({ id, box, options, value, change, disabled, tabbing, skipEnter }: {
  id: string;
  box?: PartyBox;
  options: readonly (readonly [T, string])[];
  value: T;
  change: (value: T) => void;
  disabled: boolean;
  tabbing: RefObject<boolean>;
  skipEnter?: boolean;
}) {
  const [original, setOriginal] = useState<T | null>(null);
  const open = original !== null && !disabled;
  const select = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    const list = select.current;
    if (open && list) {
      const selected = list.selectedOptions[0];
      if (selected) list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
    }
  }, [open]);

  return (
    <div className={box === 'state' ? 'relative min-w-0 max-w-64' : 'relative min-w-0'}>
      {open && (
        <span aria-hidden="true" className="cfield flex items-center justify-between gap-1">
          <span className="truncate">{options.find(([code]) => code === value)?.[1]}</span>▾
        </span>
      )}
      <select data-tab-list ref={select} id={id} data-box={box} data-enter-skip={skipEnter} value={value} disabled={disabled}
        size={open ? Math.min(7, options.length) : 1}
        className={open ? 'absolute top-full left-0 z-20 w-full border border-[#3978ae] bg-white text-[15.5px] text-black shadow-md outline-[#0078d7] [&>option]:px-2 [&>option]:py-1' : 'cfield'}
        onFocus={() => { if (tabbing.current) setOriginal(value); }}
        onBlur={() => setOriginal(null)}
        onClick={() => setOriginal(null)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || original === null) return;
          e.preventDefault();
          if (original !== value) change(original);
          setOriginal(null);
        }}
        onChange={(e) => {
          const item = options[e.currentTarget.selectedIndex];
          if (item) change(item[0]);
        }}>
        {options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
      </select>
    </div>
  );
}

/** A page of GET /api/customers. */
interface Found {
  rows: Customer[];
  hasMore: boolean;
}

/** What went wrong with a call, in words for the screen. */
const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? PARTY_SAY.needsInternet : reply.message);

/** The cloud's own search: code, name, phone, mobile or GSTIN (search_text, migration 012). */
const search = (q: string, page = 1, exact = false): Promise<ApiResult<Found>> =>
  api<Found>(`/api/customers?${new URLSearchParams({ q: q.trim(), page: String(page), ...(exact ? { exact: '1' } : {}) }).toString()}`);

/** The parties that already have a number new to this party (saved: as the cloud keeps it): Durga asks before saving. */
async function withSamePhones(form: PartyForm, saved: Customer | null): Promise<{ ok: true; rows: Customer[] } | { ok: false; say: string }> {
  const rows: Customer[] = [];
  for (const digits of phonesToCheck(form, saved)) {
    const reply = await search(digits);
    if (!reply.ok) return { ok: false, say: failed(reply) };
    rows.push(...reply.data.rows);
  }
  return { ok: true, rows };
}

/**
 * Durga's Party Master (specs/durga-party-plan.md, task 4), drawn where Classic shows. Its modes are
 * the invoice's: Start (nothing typed), New, Find (a party shown) and Edit. Every party lives in the
 * cloud, through the routes the new look uses; the checks before Save are party-form.ts's.
 */
export default function ClassicParty() {
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const tabbing = useRef(false);
  const [form, setForm] = useState<PartyForm>(blankParty);
  const formNow = useRef(form);
  useEffect(() => { formNow.current = form; }, [form]);
  /** The party found or just saved; null while a new one is typed. */
  const [officeQuery, setOfficeQuery] = useState<OfficeQuery | null>(null);
  const chooseOffice = useCallback((row: PinCode) => {
    setOfficeQuery(null);
    setForm((old) => ({ ...old, pincode: row.pincode, postOffice: row.post_office, taluk: row.taluk, district: row.district, state: row.state_code }));
  }, []);
  const autoChooseOffice = useCallback((row: PinCode): boolean => {
    const typedOffice = formNow.current.postOffice.trim().toUpperCase();
    const keepTyped = typedOffice !== '' && typedOffice !== row.post_office;
    if (!keepTyped) setOfficeQuery(null);
    setForm((old) => ({
      ...old,
      pincode: row.pincode,
      postOffice: keepTyped ? old.postOffice : row.post_office,
      taluk: keepTyped && old.taluk.trim() ? old.taluk : row.taluk,
      district: keepTyped && old.district.trim() ? old.district : row.district,
      state: row.state_code,
    }));
    return !keepTyped;
  }, []);
  const [shown, setShown] = useState<Customer | null>(null);
  const [editing, setEditing] = useState(false);
  const [explicitNew, setExplicitNew] = useState(false);
  /** The Code box takes a code or name to find (Find pressed, no party chosen yet). */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [listQuery, setListQuery] = useState('');
  /** Raised after a save or delete, so the list shows it. */
  const [listTurn, setListTurn] = useState(0);
  /** What the screen says, at its foot or beside Verify & Add at its top; one thing at a time. */
  const [said, setSaid] = useState<{ words: string; place: 'top' | 'foot' } | null>(null);
  const setSay = (words: string | null, place: 'top' | 'foot' = 'foot'): void => setSaid(words === null ? null : { words, place });
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ text: string; yes: () => void; no?: () => void } | null>(null);
  /** The GST No in Verify & Add (specs/gst-verify.md), and the active record Verify just checked. */
  const [gstNo, setGstNo] = useState('');
  const [verified, setVerified] = useState<GstFacts | null>(null);
  /** One ID per GST draft, kept across failed saves and duplicate-name confirmations. */
  const draftId = useRef<string | null>(null);
  const [fromGst, setFromGst] = useState(false);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const canAdd = verified !== null && verified.gstin === gstNo && !editing;

  function changeGstNo(next: string): void {
    setGstNo(next);
    if (verified && verified.gstin !== next) {
      setVerified(null);
      setSay(null);
    }
  }

  const blank = isBlankParty(form);
  const mode: EntryMode = shown ? (editing ? 'edit' : 'find') : finding || (blank && !explicitNew) ? 'start' : 'new';
  /** Nothing changes until Edit, as in Durga; nor while a party is being looked for. */
  const readOnly = mode === 'find' || finding || busy;
  const patch = (change: Partial<PartyForm>): void => setForm((old) => ({ ...old, ...change }));

  const focus = (selector: string): void =>
    focusLater(() => page.current?.querySelector<HTMLElement>(selector), (target) => {
      if (target instanceof HTMLInputElement && target.type !== 'date' && target.type !== 'checkbox') target.select();
    });
  const focusBox = (box: PartyBox): void => focus(`[data-box="${box}"]`);

  // Alt+N is a new party here, as on every master; without this it would open a new bill.
  useAltN(askNew);

  /** Start a blank party or load a verified business into the same editable form. */
  function startParty(words: string | null = null, draft?: ReturnType<typeof gstPartyDraft>, startNew = false): void {
    setExplicitNew(startNew);
    if (startNew) setListQuery('');
    setOfficeQuery(null);
    setShown(null);
    setEditing(false);
    setFinding(false);
    setFindText('');
    setVerified(null);
    setGstNo('');
    draftId.current = null;
    setFromGst(!!draft);
    setForm(draft?.form ?? blankParty());
    if (draft) setSay(draft.say, 'top');
    else setSay(words);
    focusBox(draft?.box ?? 'name');
  }

  /** A new party being typed is not dropped without asking. */
  function leaveTyped(then: () => void): void {
    if (mode !== 'new' || blank) return then();
    setQuestion({
      text: PARTY_SAY.clearAsk,
      yes: () => {
        setQuestion(null);
        then();
      },
    });
  }

  function askNew(): void {
    if (busy || question || comparison) return;
    if (editing) return setSay(SAY.finishEdit);
    leaveTyped(() => startParty(null, undefined, true));
  }

  function showParty(party: Customer, words: string, place: 'top' | 'foot' = 'foot', next: 'edit' | 'new' = 'edit'): void {
    setExplicitNew(false);
    setOfficeQuery(null);
    draftId.current = null;
    setFromGst(false);
    setShown(party);
    setForm(partyFromCustomer(party));
    setEditing(false);
    setFinding(false);
    setFindText('');
    setSay(words, place);
    focus(next === 'new' ? '[data-alt="n"]' : '[data-alt="e"]');
  }

  function openFind(): void {
    setExplicitNew(false);
    draftId.current = null;
    setFromGst(false);
    setOfficeQuery(null);
    setShown(null);
    setEditing(false);
    setForm(blankParty());
    setFinding(true);
    setFindText('');
    setSay(null);
    focus('#c-find');
  }

  function pressFind(): void {
    if (finding && findText.trim()) {
      void find();
    } else if (mode === 'new' && form.code.trim()) {
      rememberFind('parties', form.code);
      void find(true);
    } else leaveTyped(openFind);
  }

  async function find(direct = false): Promise<void> {
    if (busy) return;
    const raw = (direct ? form.code : findText).trim();
    const typed = /^[a-z]\s+\d{1,4}$/i.test(raw) ? raw.replace(/\s+/g, '') : raw;
    if (typed === '') return setSay(PARTY_SAY.findWhat);
    setBusy(true);
    const reply = await search(typed, 1, direct);
    setBusy(false);
    if (!reply.ok) return setSay(failed(reply));
    if (direct) {
      const record = reply.data.rows.find((row) => row.party_code === typed.toUpperCase());
      if (!record) {
        setListQuery(typed);
        focus('.cpm-code');
        return setSay(PARTY_SAY.notFound);
      }
      const select = () => showParty(record, partyFound(record));
      // A code is the lookup key. Any other draft fields still belong to the user.
      if (!fromGst && isBlankParty({ ...form, code: '' })) select();
      else leaveTyped(select);
      return;
    }
    const next = partyLookup(typed, reply.data.rows);
    if ('open' in next) return showParty(next.open, partyFound(next.open));
    setListQuery(next.list.toUpperCase());
    setSay(next.say);
    focus('#c-find');
  }

  /** Fresh from the cloud: the list may be older than another PC's change. */
  async function open(id: string): Promise<void> {
    setBusy(true);
    const reply = await api<Customer>(`/api/customers/${id}`);
    setBusy(false);
    if (reply.ok) showParty(reply.data, partyFound(reply.data));
    else setSay(failed(reply));
  }

  function openFromList(party: Customer): void {
    if (editing) return setSay(SAY.finishEdit);
    leaveTyped(() => void open(party.id));
  }

  function startEdit(): void {
    if (!shown) return;
    setEditing(true);
    setSay(null);
    focusBox('name');
  }

  function refused(reply: { code: string; message: string }): void {
    setSay(failed(reply));
    const box = refusedBox(reply.message);
    if (box) focusBox(box);
  }

  /** Durga's checks, then the same-phone question, then `send`. */
  async function checkThen(send: () => Promise<void>): Promise<void> {
    if (busy || comparison || question) return;
    const problem = partyProblem(form);
    if (problem) {
      setSay(problem.say);
      return focusBox(problem.box);
    }
    // New records compare name, address and both phone fields on the server in one pass.
    if (!shown) return send();
    setBusy(true);
    const others = await withSamePhones(form, shown);
    setBusy(false);
    if (!others.ok) return setSay(others.say);
    const same = samePhoneParty(form, others.rows, shown);
    if (!same) return send();
    setQuestion({
      text: samePhoneAsk(same.party),
      yes: () => {
        setQuestion(null);
        void send();
      },
      no: () => focusBox(same.box),
    });
  }

  async function save(): Promise<void> {
    draftId.current ??= crypto.randomUUID();
    return saveDraft(draftId.current);
  }

  async function update(): Promise<void> {
    if (!shown) return;
    setBusy(true);
    const reply = await api<Customer>(`/api/customers/${shown.id}`, 'PUT', partyBody(form));
    setBusy(false);
    if (!reply.ok) return refused(reply);
    setListTurn((turn) => turn + 1);
    showParty(reply.data, PARTY_SAY.modified);
  }

  /** Verify looks up the number without creating a party. */
  function verify(): void {
    if (busy) return;
    if (editing) return setSay(SAY.finishEdit, 'top');
    if (verified && verified.gstin === gstNo) return focus('#p-verify');
    const problem = gstProblem(gstNo);
    if (problem) {
      setVerified(null);
      setSay(problem, 'top');
      return focus('#p-verify');
    }
    void checkGst(gstNo);
  }

  async function checkGst(typed: string): Promise<void> {
    setBusy(true);
    setVerified(null);
    setSay(GST_SAY.checking, 'top');
    const got = await verifyForParty(typed);
    setBusy(false);
    if (got.to === 'gst') {
      setSay(got.say, 'top');
      return focus('#p-verify');
    }
    if (got.to === 'party') {
      return leaveTyped(() => {
        setGstNo('');
        showParty(got.party, got.say, 'top');
      });
    }
    setVerified(got.facts);
    setSay(got.say, 'top');
    focus('.cver [data-alt="a"]');
  }

  function addFromGst(): void {
    if (busy || !verified || verified.gstin !== gstNo) return;
    if (editing) return setSay(SAY.finishEdit, 'top');
    const draft = gstPartyDraft(verified);
    leaveTyped(() => startParty(null, draft));
  }

  /** Use one request ID for every Save of this draft, including duplicate confirmations. */
  async function saveDraft(id: string, others: readonly string[] = []): Promise<void> {
    setBusy(true);
    setVerified(null);
    setSay(null);
    const got = await addParty(form, id, others);
    setBusy(false);
    if (got.to === 'party') {
      setGstNo('');
      if (!got.added) {
        const box = got.codeTaken ? 'code' : 'gstin';
        setSay(got.say);
        setComparison({ candidates: [got.party], conflict: box, back: () => { setComparison(null); focusBox(box); } });
        return;
      }
      setListTurn((turn) => turn + 1);
      return showParty(got.party, got.say, fromGst ? 'top' : 'foot', 'new');
    }
    if (got.to === 'form') {
      setSay(got.say, fromGst ? 'top' : 'foot');
      return focusBox(got.box ?? 'name');
    }
    const match = samePhoneParty(form, got.candidates, null);
    setComparison({
      candidates: got.candidates,
      saveSeparate: () => {
        setComparison(null);
        void saveDraft(id, got.like);
      },
      back: () => {
        setComparison(null);
        focusBox(match?.box ?? 'name');
      },
    });
  }

  function askDelete(): void {
    const party = shown;
    if (!party) return;
    setQuestion({
      text: PARTY_SAY.deleteAsk,
      yes: () => {
        setQuestion(null);
        void remove(party);
      },
    });
  }

  /** Only a party on no bill, quote or lot goes; GST keeps the others (Mem Mode DE-ACTIVE). */
  async function remove(party: Customer): Promise<void> {
    setBusy(true);
    const reply = await api<{ deleted: boolean }>(`/api/customers/${party.id}`, 'DELETE');
    setBusy(false);
    if (!reply.ok) return setSay(reply.code === 'IN_USE' ? PARTY_SAY.inUse : failed(reply));
    setListTurn((turn) => turn + 1);
    startParty(PARTY_SAY.deleted);
  }

  function cancel(): void {
    // In Edit: the party as it was, nothing sent.
    if (editing && shown) return showParty(shown, partyFound(shown));
    leaveTyped(() => startParty());
  }

  function press(button: EntryButton): void {
    if (button === 'exit') leaveTyped(() => router.push('/home'));
    else if (button === 'new') askNew();
    else if (button === 'find') pressFind();
    else if (button === 'save') void checkThen(save);
    else if (button === 'edit') startEdit();
    else if (button === 'update') void checkThen(update);
    else if (button === 'delete') askDelete();
    else if (button === 'print' && shown) router.push('/reports/party-master');
    else if (button === 'cancel') cancel();
  }

  /** Enter on an empty line leaves the address, so Enter still moves on as in Durga. */
  function onAddressKey(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const box = event.currentTarget;
    const before = box.value.slice(0, box.selectionStart);
    if (box.selectionStart !== box.value.length || !(before === '' || before.endsWith('\n'))) return;
    event.preventDefault();
    patch({ address: box.value.replace(/\n+$/, '') });
    focusNext(box);
  }

  /** Enter on the last box goes to Save (or Update), and Enter there presses it. */
  function onLastKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    focus('[data-alt="s"], [data-alt="u"]');
  }

  /** New is above Save in the column. Visit Save first, without looping back to it. */
  function onPartyKey(event: KeyboardEvent<HTMLFormElement>): void {
    tabbing.current = event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.defaultPrevented;
    if (!tabbing.current) return enterAdvances(event);
    if (mode !== 'new' || busy || question || comparison) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest('.cpm-check, .cbtns')) return;
    const order = ['.cpm-check input', '[data-alt="s"]', '[data-alt="n"]', '[data-alt="f"]', '[data-alt="c"]'];
    const index = order.findIndex((selector) => target.matches(selector));
    const next = order[index + (event.shiftKey ? -1 : 1)];
    if (index < 0 || !next) return;
    const button = event.currentTarget.querySelector<HTMLElement>(next);
    if (!button || button.matches(':disabled')) return;
    event.preventDefault();
    button.focus();
  }

  const code = form.code.trim();
  return (
    <form
      ref={page} className="cinv cparty" aria-label="Party Master" noValidate onKeyDown={onPartyKey}
      onPointerDownCapture={() => { tabbing.current = false; }}
      onKeyUp={() => { tabbing.current = false; }}
      onSubmit={(event) => {
        event.preventDefault();
        // A GST draft is saved only by the Save button or its Alt+S shortcut.
        if (fromGst) return;
        if (mode === 'new') void checkThen(save);
        else if (mode === 'edit') void checkThen(update);
      }}
    >
      <GstBar gstin={gstNo} onGstin={changeGstNo} onVerify={verify} onAdd={addFromGst} canAdd={canAdd} busy={busy} say={said?.place === 'top' ? said.words : null} />
      <div className="cinv-left">
        <section className="cbox chead" aria-label="Party">
          {mode === 'new' && <span className="ccap">New Party</span>}
          <div className="cpm-row">
            <label className="clabel" htmlFor="p-name">Code / Name</label>
            <div className="flex min-w-0 gap-2">
              {finding ? (
                <FindInput scope="parties"
                  id="c-find" className="cfield cinvno-in" aria-label="Find a party: code or name" placeholder="Code or name" data-enter-skip autoComplete="off" maxLength={60} value={findText} readOnly={busy}
                  onText={setFindText}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void find();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      startParty();
                    }
                  }}
                />
              ) : (
                <input
                  aria-label="Party code" className="cfield cpm-code" data-box="code" placeholder="Auto" autoComplete="off" maxLength={5} disabled={readOnly} value={form.code}
                  onChange={(event) => patch({ code: event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '') })}
                />
              )}
              <input id="p-name" className="cfield min-w-0 flex-1" data-box="name" autoFocus autoComplete="off" maxLength={120} disabled={readOnly} value={form.name} onChange={(event) => patch({ name: event.target.value })} />
            </div>
          </div>
        </section>

        <section className="cbox chead" aria-label="Address Details">
          <span className="ccap">Address Details</span>
          <div className="cpm-row">
            <label className="clabel" htmlFor="p-address">Street, Place Name</label>
            <textarea id="p-address" className="cfield cpm-address" data-box="address" rows={2} maxLength={500} disabled={readOnly} value={form.address} onChange={(event) => patch({ address: event.target.value })} onKeyDown={onAddressKey} />
          </div>
          <div className="cpm-grid mt-1.5">
            {([['postOffice', 'Post Office'], ['pincode', 'PIN Code'], ['taluk', 'Taluk'], ['district', 'District']] as const).map(([field, label]) =>
              <div key={field} className="contents">
                <label className="clabel" htmlFor={'p-' + field}>{label}</label>
                <input id={'p-' + field} className="cfield uppercase" data-box={field} autoComplete="off" disabled={readOnly}
                  maxLength={field === 'pincode' ? 6 : 60} inputMode={field === 'pincode' ? 'numeric' : 'text'} value={form[field]}
                  onChange={(e) => {
                    const value = e.target.value;
                    patch({ [field]: value });
                    setOfficeQuery(value.trim() ? { field, value } : null);
                  }} />
              </div>)}
            <label className="clabel" htmlFor="p-state">State</label>
            <PartySelect id="p-state" box="state" skipEnter tabbing={tabbing} disabled={readOnly}
              options={STATE_OPTIONS} value={form.state} change={(state) => { setOfficeQuery(null); patch({ state }); }} />
            <label className="clabel" htmlFor="p-type">Type</label>
            <PartySelect id="p-type" box="partyType" tabbing={tabbing} disabled={readOnly}
              options={TYPE_OPTIONS} value={form.partyType} change={(partyType) => patch({ partyType })} />
          </div>
        </section>

        <section className="cbox citems" aria-label="Contact Details">
          <span className="ccap">Contact Details</span>
          <div className="cpm-grid">
            <label className="clabel" htmlFor="p-phone">Phone No.</label>
            <input id="p-phone" className="cfield" data-box="phone" type="tel" autoComplete="off" maxLength={20} disabled={readOnly} value={form.phone} onChange={(event) => patch({ phone: event.target.value })} />
            <label className="clabel" htmlFor="p-mobile">Mobile No.</label>
            <input id="p-mobile" className="cfield" data-box="mobile" type="tel" autoComplete="off" maxLength={20} disabled={readOnly} value={form.mobile} onChange={(event) => patch({ mobile: event.target.value })} />
            <label className="clabel" htmlFor="p-email">Email ID</label>
            <input id="p-email" className="cfield" data-box="email" inputMode="email" autoComplete="off" maxLength={120} disabled={readOnly} value={form.email} onChange={(event) => patch({ email: event.target.value })} />
            <label className="clabel cmem" htmlFor="p-mem">Mem Mode</label>
            <PartySelect id="p-mem" skipEnter tabbing={tabbing} disabled={readOnly}
              options={MEMBER_OPTIONS} value={form.active ? 'active' : 'off'} change={(mode) => patch({ active: mode === 'active' })} />
            <label className="clabel" htmlFor="p-fax">Fax No.</label>
            <input id="p-fax" className="cfield" data-box="fax" maxLength={20} disabled={readOnly} value={form.fax} onChange={(e) => patch({ fax: e.target.value })} />
            <label className="clabel" htmlFor="p-web">Web Site</label>
            <input id="p-web" className="cfield" data-box="website" maxLength={120} disabled={readOnly} value={form.website} onChange={(e) => patch({ website: e.target.value })} />
            <label className="clabel" htmlFor="p-person">Person</label>
            <input id="p-person" className="cfield" data-box="person" autoComplete="off" maxLength={60} disabled={readOnly} value={form.person} onChange={(event) => patch({ person: event.target.value })} />
            <label className="clabel" htmlFor="p-pmobile">Mobile No.</label>
            <input id="p-pmobile" className="cfield" aria-label="Person's mobile no." data-box="personMobile" type="tel" autoComplete="off" maxLength={20} disabled={readOnly} value={form.personMobile} onChange={(event) => patch({ personMobile: event.target.value })} />
          </div>
        </section>

        <section className="cbox creg" aria-label="Registration Details">
          <span className="ccap">Registration Details</span>
          <div className="cpm-grid">
            <label className="clabel" htmlFor="p-gstin">GST No</label>
            <input
              id="p-gstin" className="cfield uppercase" data-box="gstin" placeholder="None" autoComplete="off" disabled={readOnly} value={form.gstin}
              onChange={(event) => {
                const gstin = cleanGstin(event.target.value);
                const state = gstin.slice(0, 2);
                patch({ gstin, ...(state in GST_STATES ? { state } : {}) });
              }}
            />
            <label className="clabel" htmlFor="p-gstdate">GST Date</label>
            <input id="p-gstdate" className="cfield" data-box="gstDate" type="date" disabled={readOnly} value={form.gstDate} onChange={(event) => patch({ gstDate: event.target.value })} />
            <label className="clabel" htmlFor="p-opening">Opening Bal. ₹</label>
            <input id="p-opening" className="cfield cnum" data-box="opening" inputMode="decimal" autoComplete="off" maxLength={15} disabled={readOnly} value={form.opening} onChange={(event) => patch({ opening: event.target.value.trim() })} onKeyDown={onLastKey} />
            <label className="cpm-check col-span-2">
              <input type="checkbox" data-enter-skip disabled={readOnly} checked={form.sez} onChange={(event) => patch({ sez: event.target.checked })} /> SEZ unit (IGST)
            </label>
          </div>
        </section>

        {officeQuery && !readOnly && !busy && !question && !comparison && <OfficeLookup query={officeQuery} onChoose={chooseOffice} onAutoChoose={autoChooseOffice} />}
        <div className="cfoot">
          <span className="cdelhint">Code {code === '' ? 'on Save' : code}</span>
          {said?.place === 'foot' ? <span role="status" className="csay">{said.words}</span> : null}
        </div>
      </div>

      <ButtonColumn mode={mode} onPress={press} busy={busy || !!question || !!comparison} skip={['n']} />
      <PartyMasterList query={listQuery} onQuery={setListQuery} turn={listTurn} picked={shown?.id ?? null} onPick={openFromList} />
      {comparison && <PartyComparison draft={form} comparison={comparison} open={(party) => {
        setComparison(null);
        openFromList(party);
      }} />}
      <ConfirmDialog
        text={question?.text ?? null} onYes={() => question?.yes()}
        onNo={() => {
          setQuestion(null);
          question?.no?.();
        }}
      />
    </form>
  );
}

/**
 * Durga's list beside the Party Master: Code | Party Name, names in capitals, 50 at a time, every
 * party (DE-ACTIVE ones say so). Its box finds by code, name, phone or GSTIN; Enter there goes to
 * the first party. Double-click or Enter opens one.
 */
function PartyMasterList({ query, onQuery, turn, picked, onPick }: {
  query: string;
  onQuery: (query: string) => void;
  /** Raised when a party was saved or deleted. */
  turn: number;
  picked: string | null;
  onPick: (party: Customer) => void;
}) {
  const [rows, setRows] = useState<Customer[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void search(query).then((reply) => {
        if (left) return;
        if (!reply.ok) return setSaid(failed(reply));
        setRows(reply.data.rows);
        setPage(1);
        setMore(reply.data.hasMore);
        setSaid(reply.data.rows.length === 0 ? PARTY_SAY.noParties : null);
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [query, turn]);

  async function showMore(): Promise<void> {
    const reply = await search(query, page + 1);
    if (!reply.ok) return setSaid(failed(reply));
    setRows((old) => [...old, ...reply.data.rows]);
    setPage(page + 1);
    setMore(reply.data.hasMore);
  }

  return (
    <div className="cparties cpm-list">
      <div className="cparties-find">
        <FindInput scope="parties" live
          aria-label="Find a party" placeholder="Find a party: code or name" data-enter-skip className="cfield" maxLength={60} value={query}
          onText={(text) => onQuery(text.toUpperCase())}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.ctrlKey || event.altKey) return;
            event.preventDefault();
            event.currentTarget.closest('.cpm-list')?.querySelector<HTMLElement>('tbody tr')?.focus();
          }}
        />
      </div>
      <div className="cpm-scroll">
        <table className="ctable ccodes">
          <thead><tr><th>Code</th><th>Party Name</th></tr></thead>
          <tbody>
            {rows.map((party) => (
              <tr
                key={party.id} tabIndex={0} aria-selected={party.id === picked} className={party.is_active ? undefined : 'cpm-off'} title={party.name}
                onDoubleClick={() => onPick(party)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  onPick(party);
                }}
              >
                <td>{party.party_code}</td>
                <td><span className="cpm-name"><span>{party.name.toUpperCase()}</span>{party.is_active ? null : <small>DE-ACTIVE</small>}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {more ? <button type="button" className="csmall cpm-more" onClick={() => void showMore()}>More parties</button> : null}
      </div>
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </div>
  );
}
