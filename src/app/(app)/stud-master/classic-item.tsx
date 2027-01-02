'use client';

import { rememberFind } from '@/lib/find-history';
import { FindInput } from '@/components/find-input';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { focusLater } from '@/components/classic/focus-later';
import { enterAdvances, isEnter } from '@/components/enter-advance';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown, type ApiResult } from '@/lib/api-client';
import { SAY, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import {
  billPreview, isBlankItem, ITEM_SAY, itemForm, itemGstRates, itemGstFromHalf, itemFound, itemLookup, itemProblem, itemRefusal, itemSaved, nameToCheck, sameNameAsk, sameNameItem,
  unchanged, type ItemBox,
} from '@/lib/item-form';
import { rateText, trimZeros } from '@/lib/money';
import { offlineEngine, type OfflineEngine } from '@/lib/offline';
import { blankProduct, productInput, type ProductForm } from '@/lib/product-form';
import { ownCode, productCode, productName } from '@/lib/products';
import { DirectoryGrid } from '@/components/classic/directory';
import { altLetter } from '@/lib/classic-keys';
import { GroupMaster, groupColumns, groupCells } from './group-master';
import { ItemDescription, ItemGroupField, tabItemActions } from './item-entry-fields';
import { StockFields } from './stock-fields';
import type { ItemGroup, StudItem } from '@/lib/schemas/masters';

/** Keep a partially typed decimal in the active box. The item still stores one total rate. */
function ItemGstFields({ total, disabled, change, next }: { total: string; disabled: boolean; change: (rate: string) => void; next: () => void }) {
  const rates = itemGstRates(total);
  const [draft, setDraft] = useState<{ box: 'cgst' | 'sgst'; typed: string } | null>(null);
  const half = (box: 'cgst' | 'sgst') => (
    <label className="citem-tax-pair">
      <span className="clabel">{box.toUpperCase()} %</span>
      <input id={'i-' + box} className="cfield cnum" data-box={box} data-enter-skip inputMode="decimal" autoComplete="off"
        maxLength={6} disabled={disabled} value={draft?.box === box && !disabled ? draft.typed : rates[box]}
        onChange={(event) => {
          const typed = event.target.value.trim();
          setDraft({ box, typed });
          change(itemGstFromHalf(typed));
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (isEnter(event)) {
            event.preventDefault();
            next();
          }
        }}
      />
    </label>
  );
  return (
    <div className="citem-tax" role="group" aria-label="GST rates" title="Enter IGST or one local rate. The other rates fill automatically.">
      {half('cgst')}
      <span aria-hidden="true">+</span>
      {half('sgst')}
      <span aria-hidden="true">=</span>
      <label className="citem-tax-pair">
        <span className="clabel">IGST %</span>
        <input id="i-gst" className="cfield cnum" data-box="gst" inputMode="decimal" autoComplete="off" maxLength={6}
          disabled={disabled} value={rates.igst} onChange={(event) => change(event.target.value.trim())} />
      </label>
    </div>
  );
}

/** A page of GET /api/stud-items. */
interface Found {
  rows: StudItem[];
  hasMore: boolean;
}

/** What went wrong with a call, in words for the screen. */
const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? ITEM_SAY.needsInternet : reply.message);

/** The cloud's own search, as the Products page and the bill find: the Product ID first, then name, code or size (search_text). */
const search = (q: string, page = 1, group?: string, exact = false): Promise<ApiResult<Found>> => {
  const params = new URLSearchParams({ q: q.trim(), page: String(page) });
  if (group) params.set('group', group);
  if (exact) params.set('exact', '1');
  return api<Found>('/api/stud-items?' + params);
};

/**
 * This PC's copy of the products, which a bill made without the cloud finds them in. Best effort: the
 * next refresh brings it up to date. Kept here, not in offline.ts, which the bill screen loads.
 */
const inCopy = (work: (engine: OfflineEngine) => Promise<void>): void =>
  void offlineEngine().then((engine) => (engine ? work(engine) : undefined)).catch(() => undefined);

/**
 * Durga's Item Master (specs/durga-item-plan.md, task 2), drawn where Classic shows: the Products page's
 * fields in Durga's places and words. Its modes are the Party Master's: Start (nothing typed), New,
 * Find (an item shown) and Edit. Every item lives in the cloud, through the routes the Products page
 * uses; the checks before Save are item-form.ts's, and the weights billing-math's.
 */
export default function ClassicItem({ group, back, openGroup, initialDialog }: {
  group?: ItemGroup;
  back?: () => void;
  openGroup?: (row: ItemGroup) => void;
  initialDialog?: ItemGroup | undefined;
}) {
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const tabbing = useRef(false);
  const [lastDescription, setLastDescription] = useState('');
  const empty = { ...blankProduct, gst: '18', groupId: group?.id ?? '' };
  const [form, setForm] = useState<ProductForm>(empty);
  /** The item found or just saved; null while a new one is typed. */
  const [shown, setShown] = useState<StudItem | null>(null);
  const [groups, setGroups] = useState<ItemGroup[]>(group ? [group] : []);
  const [groupList, setGroupList] = useState(false);
  const [groupDialog, setGroupDialog] = useState<{ initial?: ItemGroup } | null>(initialDialog ? { initial: initialDialog } : null);
  const [groupTurn, reloadGroups] = useState(0);
  const [editing, setEditing] = useState(false);
  /** New opens a fresh entry even before the first keystroke. */
  const [explicitNew, setExplicitNew] = useState(false);
  /** The Item Code box takes an ID, code or name to find (Find pressed, no item chosen yet). */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [listQuery, setListQuery] = useState('');
  /** Raised after a save or delete, so the list shows it. */
  const [listTurn, setListTurn] = useState(0);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ text: string; yes: () => void; no?: () => void } | null>(null);

  useEffect(() => {
    if (group) return;
    let closed = false;
    void api<{ rows: ItemGroup[] }>('/api/item-groups').then((reply) => {
      if (closed) return;
      if (reply.ok) setGroups(reply.data.rows);
      else setSay(failed(reply));
    });
    return () => { closed = true; };
  }, [group, groupTurn]);

  const modal = !!groupDialog || !!question;
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (!busy && !modal && altLetter(e) === 'g') {
        e.preventDefault();
        page.current?.querySelector<HTMLButtonElement>('.citem-groups')?.click();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, modal]);

  // The initial group and GST are not unsaved changes.
  const blank = isBlankItem(form, empty);
  const mode: EntryMode = shown ? (editing ? 'edit' : 'find') : finding || (blank && !explicitNew) ? 'start' : 'new';
  /** Nothing changes until Edit, as in Durga; nor while an item is being looked for. */
  const readOnly = mode === 'find' || finding || busy;
  const patch = (change: Partial<ProductForm>): void => setForm((old) => ({ ...old, ...change }));

  const focus = (selector: string): void =>
    focusLater(() => page.current?.querySelector<HTMLElement>(selector), (target) => {
      if (target instanceof HTMLInputElement && target.type !== 'checkbox') target.select();
    });
  const focusBox = (box: ItemBox): void => focus(`[data-box="${box}"]`);

  // Alt+N is a new item here, as on every master; without this it would open a new bill.
  useAltN(() => { if (!busy && !modal) askNew(); });

  /** Both Start and New clear the item, retaining the group when opened from Group Master. */
  function toStart(words: string | null = null, startNew = false): void {
    setExplicitNew(startNew);
    setGroupList(false);
    setShown(null);
    setEditing(false);
    setFinding(false);
    setFindText('');
    setForm(empty);
    if (group || startNew) setListQuery('');
    setSay(words);
    focusBox('code');
  }

  /** A new item being typed is not dropped without asking. */
  function leaveTyped(then: () => void): void {
    if (mode !== 'new' || blank) return then();
    setQuestion({
      text: ITEM_SAY.clearAsk,
      yes: () => {
        setQuestion(null);
        then();
      },
    });
  }

  function askNew(): void {
    if (editing) return setSay(SAY.finishEdit);
    leaveTyped(() => toStart(null, true));
  }

  function showItem(item: StudItem, words: string, next: 'new' | 'edit' = 'edit'): void {
    setExplicitNew(false);
    setGroupList(false);
    setShown(item);
    setForm(itemForm(item));
    setEditing(false);
    setFinding(false);
    setFindText('');
    setSay(words);
    focus(next === 'new' ? '[data-alt="n"]' : '[data-alt="e"]');
  }

  function openFind(): void {
    setGroupList(false);
    setShown(null);
    setEditing(false);
    setForm(empty);
    setFinding(true);
    setFindText('');
    setSay(null);
    focus('#c-find');
  }

  function pressFind(): void {
    if (finding && findText.trim()) {
      void find();
    } else if (mode === 'new' && form.code.trim()) {
      rememberFind('items:' + (group?.id ?? ''), form.code);
      void find(true);
    } else leaveTyped(openFind);
  }

  async function find(direct = false): Promise<void> {
    if (busy) return;
    const typed = (direct ? form.code : findText).trim();
    if (typed === '') return setSay(ITEM_SAY.findWhat);
    setBusy(true);
    const reply = await search(typed, 1, group?.id, direct);
    setBusy(false);
    if (!reply.ok) return setSay(failed(reply));
    if (direct) {
      const record = reply.data.rows.find((row) => row.sku_code === typed.toUpperCase());
      if (!record) {
        setListQuery(typed);
        focus('#i-code');
        return setSay(ITEM_SAY.notFound);
      }
      const select = () => showItem(record, itemFound(record));
      // A code is the lookup key. Any other draft fields still belong to the user.
      if (isBlankItem({ ...form, code: '' }, empty)) select();
      else leaveTyped(select);
      return;
    }
    const next = itemLookup(typed, reply.data.rows);
    // Just read from the cloud: shown as it is.
    if ('open' in next) return showItem(next.open, itemFound(next.open));
    setListQuery(next.list.toUpperCase());
    setSay(next.say);
    focus('#c-find');
  }

  /** Fresh from the cloud: the list may be older than another PC's change. */
  async function open(id: string): Promise<void> {
    setBusy(true);
    const reply = await api<StudItem>(`/api/stud-items/${id}`);
    setBusy(false);
    if (!reply.ok) return setSay(failed(reply));
    if (group && reply.data.group_id !== group.id) {
      setListTurn((n) => n + 1);
      return setSay(ITEM_SAY.notFound);
    }
    showItem(reply.data, itemFound(reply.data));
  }

  function openFromList(item: StudItem): void {
    if (editing) return setSay(SAY.finishEdit);
    leaveTyped(() => void open(item.id));
  }

  function startEdit(): void {
    if (!shown) return;
    setEditing(true);
    setSay(null);
    focusBox('code');
  }

  function refused(reply: { code: string; message: string }): void {
    if (isDown(reply)) return setSay(ITEM_SAY.needsInternet);
    const { box, say: words } = itemRefusal(reply);
    setSay(words);
    if (box) focusBox(box);
  }

  function askSave(send: () => Promise<void>): void {
    setQuestion({
      text: ITEM_SAY.saveAsk,
      yes: () => {
        setQuestion(null);
        void send();
      },
    });
  }

  /** Durga's checks, then the same-description question, then her own question, then `send`. */
  async function checkThen(send: () => Promise<void>): Promise<void> {
    if (busy) return;
    if ((!shown || ownCode(shown) !== null) && form.code.trim() === '') {
      setSay('Enter Item Code');
      return focusBox('code');
    }
    // Nothing to send: no empty change in the edit log.
    if (editing && shown && unchanged(form, shown)) return showItem(shown, ITEM_SAY.notModified);
    const problem = itemProblem(form);
    if (problem) {
      setSay(problem.say);
      return focusBox(problem.box);
    }
    const name = nameToCheck(form, shown);
    if (name !== null) {
      setBusy(true);
      const reply = await search(name);
      setBusy(false);
      if (!reply.ok) return setSay(failed(reply));
      const same = sameNameItem(form, reply.data.rows, shown);
      if (same) {
        return setQuestion({
          text: sameNameAsk(same),
          yes: () => {
            setQuestion(null);
            // The box closes, then opens again with Durga's own question and Yes ready.
            setTimeout(() => askSave(send), 0);
          },
          no: () => focusBox('name'),
        });
      }
    }
    askSave(send);
  }

  /** The list shows it, and this PC's copy keeps it (or lets it go, when it is DE-ACTIVE). */
  function kept(item: StudItem): void {
    inCopy((engine) => engine.keepProduct(item));
    setListTurn((turn) => turn + 1);
  }

  async function save(): Promise<void> {
    setBusy(true);
    const reply = await api<StudItem>('/api/stud-items', 'POST', productInput(form));
    setBusy(false);
    if (!reply.ok) return refused(reply);
    kept(reply.data);
    setLastDescription(reply.data.name ?? '');
    showItem(reply.data, itemSaved(reply.data), 'new');
  }

  async function update(): Promise<void> {
    if (!shown) return;
    setBusy(true);
    const reply = await api<StudItem>(`/api/stud-items/${shown.id}`, 'PUT', productInput(form));
    setBusy(false);
    if (!reply.ok) return refused(reply);
    kept(reply.data);
    if (reply.data.name !== shown.name) setLastDescription(reply.data.name ?? '');
    showItem(reply.data, ITEM_SAY.saved);
  }

  function askDelete(): void {
    const item = shown;
    if (!item) return;
    setQuestion({
      text: ITEM_SAY.deleteAsk,
      yes: () => {
        setQuestion(null);
        void remove(item);
      },
    });
  }

  /** Only an item on no bill goes; GST keeps the others (Status DE-ACTIVE). */
  async function remove(item: StudItem): Promise<void> {
    setBusy(true);
    const reply = await api<{ deleted: boolean }>(`/api/stud-items/${item.id}`, 'DELETE');
    setBusy(false);
    if (!reply.ok) return setSay(reply.code === 'IN_USE' ? ITEM_SAY.inUse : failed(reply));
    inCopy((engine) => engine.forgetProduct(item.id));
    setListTurn((turn) => turn + 1);
    toStart(ITEM_SAY.deleted);
  }

  function cancel(): void {
    // In Edit: the item as it was, nothing sent.
    if (editing && shown) return showItem(shown, itemFound(shown));
    leaveTyped(() => toStart());
  }

  function press(button: EntryButton): void {
    if (button === 'exit') leaveTyped(back ?? (() => router.push('/home')));
    else if (button === 'new') askNew();
    else if (button === 'find') pressFind();
    else if (button === 'save') void checkThen(save);
    else if (button === 'edit') startEdit();
    else if (button === 'update') void checkThen(update);
    else if (button === 'delete') askDelete();
    else if (button === 'print' && shown) router.push('/reports/item-master');
    else if (button === 'cancel') cancel();
  }

  /** Enter on the last box goes to Save (or Update), and Enter there presses it. */
  function onLastKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    focus('[data-alt="s"], [data-alt="u"]');
  }

  function closeGroups(): void {
    setGroupDialog(null);
    reloadGroups((n) => n + 1);
    focus('[data-alt="g"]');
  }

  return (
    <>
    {groupDialog && <GroupMaster initial={groupDialog.initial} exit={closeGroups}
      savedAction={openGroup && mode !== 'new' && !editing
        ? { label: 'View / Add Items', run: openGroup }
        : { label: 'Use this group', run: (chosen) => {
        patch({ groupId: chosen.id });
        setGroupList(false);
        closeGroups();
      } }}
      onChange={(savedGroup, id) => {
        setGroups((old) => [...old.filter((g) => g.id !== id), ...(savedGroup ? [savedGroup] : [])].sort((a, b) => a.group_code.localeCompare(b.group_code)));
        if (!savedGroup && form.groupId === id) patch({ groupId: '' });
      }} />}
    <form
      ref={page} className="cinv citem" aria-label="Item Master" noValidate
      onPointerDownCapture={() => { tabbing.current = false; }}
      onKeyUp={() => { tabbing.current = false; }}
      onKeyDown={(event) => {
        tabbing.current = event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.defaultPrevented;
        if (tabbing.current) tabItemActions(event);
        else enterAdvances(event);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === 'new') void checkThen(save);
        else if (mode === 'edit') void checkThen(update);
      }}
    >
      <div className="cinv-left">
        <div className="citem-top">
          <label className="clabel" htmlFor={finding ? 'c-find' : 'i-code'}>Item Code</label>
          {finding ? (
            <FindInput scope={'items:' + (group?.id ?? '')}
              id="c-find" className="cfield cinvno-in citem-find" aria-label="Find an item: Product ID, item code or name" placeholder="ID, code or name" data-enter-skip autoComplete="off" maxLength={60} value={findText} readOnly={busy}
              onText={setFindText}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void find();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  toStart();
                }
              }}
            />
          ) : (
            <input
              id="i-code" className="cfield citem-code" data-box="code" placeholder="Enter item code" autoFocus autoComplete="off" maxLength={40} disabled={readOnly} value={form.code} title={form.code}
              onChange={(event) => patch({ code: event.target.value.toUpperCase().replace(/[^0-9A-Z._/|\-]/g, '') })}
            />
          )}
          <span className="clabel citem-idlabel">Product ID</span>
          <output className="cinvno" aria-label="Product ID">{shown ? productCode(shown.product_no) : ''}</output>
        </div>

        <section className="cbox chead" aria-label="Item Details">
          <span className="ccap">{mode === 'new' ? 'New Item' : 'Item Details'}</span>
          <div className="citem-grid">
            <div className="citem-tax-line">
              <label className="clabel" htmlFor="i-hsn">HSN Code</label>
              <input
                id="i-hsn" className="cfield" data-box="hsn" inputMode="numeric" autoComplete="off" maxLength={8} disabled={readOnly} value={form.hsn}
                onChange={(event) => patch({ hsn: event.target.value.replace(/\D/g, ''), hsnOffered: false })}
              />
              <ItemGstFields total={form.gst} disabled={readOnly} change={(gst) => patch({ gst })} next={() => focusBox('name')} />
            </div>
            <label className="clabel" htmlFor="i-name">Description</label>
            <ItemDescription value={form.name} disabled={readOnly} previous={shown ? '' : lastDescription} change={(name) => patch({ name })} />
            <label className="clabel" htmlFor="i-status">Status</label>
            <select id="i-status" className="cfield citem-status" data-enter-skip disabled={readOnly} value={form.active ? 'active' : 'off'} onChange={(event) => patch({ active: event.target.value === 'active' })}>
              <option value="active">ACTIVE</option>
              <option value="off">DE-ACTIVE</option>
            </select>
            <label className="clabel" htmlFor="item-group">Item Group</label>
            <ItemGroupField groups={groups} disabled={readOnly || !!group} value={form.groupId} tabbing={tabbing}
              change={(groupId) => patch({ groupId })} />
          </div>
        </section>

        <section className="cbox creg" aria-label="Rate Details">
          <span className="ccap">Rate Details</span>
          <div className="citem-rates">
            <label className="clabel" htmlFor="i-rp">Rate / Piece</label>
            <input id="i-rp" className="cfield cnum" data-box="ratePiece" inputMode="decimal" autoComplete="off" maxLength={14} disabled={readOnly} value={form.ratePiece} onChange={(event) => patch({ ratePiece: event.target.value.trim() })} />
            <label className="clabel" htmlFor="i-rk">Rate / Kg</label>
            <input id="i-rk" className="cfield cnum" data-box="rateKg" inputMode="decimal" autoComplete="off" maxLength={14} disabled={readOnly} value={form.rateKg} onChange={(event) => patch({ rateKg: event.target.value.trim() })} />
          </div>
        </section>

        <StockFields form={form} patch={patch} locked={readOnly} onLastKey={onLastKey} />
        <div className="cfoot">
          {!say && (form.name.trim() || form.isStud)
            ? <span className="cdelhint citem-preview" title={billPreview(form)}>On bill · {billPreview(form)}</span>
            : <span className="cdelhint">The Product ID is for typing; it never goes on a bill</span>}
          {say ? <span role="status" className="csay">{say}</span> : explicitNew && blank ? (
            <span role="status" className="csay">New item · Enter Item Code</span>
          ) : null}
        </div>
      </div>

      <ButtonColumn mode={mode} onPress={press} busy={busy || modal} skip={['n']}
        afterNew={
          <button type="button" className="cbtn citem-groups" data-alt="g" disabled={busy || modal || (!!group && editing)}
            title={group ? 'Back to Groups (Alt+G)' : 'Group Master (Alt+G)'} onClick={() => group ? press('exit') : setGroupDialog({})}>
            <span><u>G</u>roups</span>
          </button>
        } />
      <div className="citem-list">
        <div className="cparties-find">
          {group ? (
            <strong className="max-w-[40%] truncate self-center px-3 text-[#003d83]" title={group.group_name}>Items · {group.group_name}</strong>
          ) : <div className="master-tabs">
            <button type="button" aria-pressed={!groupList} onClick={() => setGroupList(false)}>Items</button>
            <button type="button" aria-pressed={groupList} onClick={() => setGroupList(true)}>Groups</button>
          </div>}
          {!groupList && <FindInput scope={'items:' + (group?.id ?? '')} live
            aria-label="Find an item" placeholder="Find an item: ID, code, name or size" data-enter-skip className="cfield" maxLength={60} value={listQuery}
            onText={setListQuery}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              event.currentTarget.closest('.citem-list')?.querySelector<HTMLElement>('tbody tr')?.focus();
            }} />}
        </div>
        {groupList ? <div className="citem-scroll">
          <DirectoryGrid columns={groupColumns} rows={groups} cells={groupCells} selected={form.groupId} open={(initial) => setGroupDialog({ initial })} />
          {!groups.length && <div className="bg-white p-2">Use Group (Alt+G) to add a group.</div>}
        </div> : <ItemMasterList group={group?.id} query={listQuery} turn={listTurn} picked={shown?.id ?? null} onPick={openFromList} />}
      </div>
      <ConfirmDialog
        text={question?.text ?? null} onYes={() => question?.yes()}
        onNo={() => {
          setQuestion(null);
          question?.no?.();
        }}
      />
    </form>
    </>
  );
}

/**
 * Durga's list under the Item Master: Item Code | Description | HSN | GST % | Rate / Piece | Rate / Kg,
 * descriptions in capitals, 50 at a time, every item (DE-ACTIVE ones say so). Item Code is the item's
 * own code, else its Product ID. Its box finds by ID, code, name or size; Enter there goes to the first
 * item. Double-click or Enter opens one.
 */
function ItemMasterList({ query, turn, picked, onPick, group }: {
  group: string | undefined;
  query: string;
  /** Raised when an item was saved or deleted. */
  turn: number;
  picked: string | null;
  onPick: (item: StudItem) => void;
}) {
  const [rows, setRows] = useState<StudItem[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void search(query, 1, group).then((reply) => {
        if (left) return;
        if (!reply.ok) return setSaid(failed(reply));
        setRows(reply.data.rows);
        setPage(1);
        setMore(reply.data.hasMore);
        setSaid(reply.data.rows.length === 0 ? ITEM_SAY.noItems : null);
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [query, turn, group]);

  async function showMore(): Promise<void> {
    const reply = await search(query, page + 1, group);
    if (!reply.ok) return setSaid(failed(reply));
    setRows((old) => [...old, ...reply.data.rows]);
    setPage(page + 1);
    setMore(reply.data.hasMore);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="citem-scroll">
        <table className="ctable">
          <thead><tr><th>Item Code</th><th>Description</th><th>HSN</th><th className="cnum">GST %</th><th className="cnum">Rate / Piece</th><th className="cnum">Rate / Kg</th></tr></thead>
          <tbody>
            {rows.map((item) => (
              <tr
                key={item.id} tabIndex={0} aria-selected={item.id === picked} className={item.is_active ? undefined : 'cpm-off'} title={productName(item)}
                onDoubleClick={() => onPick(item)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  onPick(item);
                }}
              >
                <td>{item.sku_code}</td>
                <td className="citem-desc"><span className="cpm-name"><span>{productName(item).toUpperCase()}</span>{item.is_active ? null : <small>DE-ACTIVE</small>}</span></td>
                <td>{item.hsn_sac}</td>
                <td className="cnum">{trimZeros(item.gst_rate_percent)}</td>
                <td className="cnum">{item.default_rate_per_piece ? rateText(item.default_rate_per_piece) : ''}</td>
                <td className="cnum">{item.default_rate_per_kg ? rateText(item.default_rate_per_kg) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {more ? <button type="button" className="csmall cpm-more" onClick={() => void showMore()}>More items</button> : null}
      </div>
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </div>
  );
}
