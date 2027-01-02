'use client';

import { rememberFind } from '@/lib/find-history';
import { FindInput } from '@/components/find-input';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown } from '@/lib/api-client';
import type { EntryButton, EntryMode } from '@/lib/entry-mode';
import { ButtonColumn, SAVE_BUTTON } from './button-column';
import { ConfirmDialog } from './confirm-dialog';
import { focusLater } from './focus-later';

export interface PageRows<T> { rows: T[]; hasMore?: boolean }

interface GridProps<T> {
  rows: readonly T[];
  selected?: string | undefined;
  columns: readonly string[];
  cells: (row: T) => readonly string[];
  open: (row: T) => void;
}

export function DirectoryGrid<T extends { id: string }>({ rows, selected, columns, cells, open }: GridProps<T>) {
  return (
    <table className="ctable master-grid">
      <thead><tr>{columns.map((label) => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => (
        <tr key={row.id} aria-selected={selected === row.id} tabIndex={0} onDoubleClick={() => open(row)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); open(row); }
          }}>
          {cells(row).map((value, i) => <td key={columns[i]}>{value}</td>)}
        </tr>
      ))}</tbody>
    </table>
  );
}

interface DirectoryProps<T, F> extends Pick<GridProps<T>, 'columns' | 'cells'> {
  title: string;
  newEntry?: { title: string; hint: string };
  path: string;
  blank: () => F;
  empty: (form: F) => boolean;
  from: (row: T) => F;
  same: (form: F, row: T) => boolean;
  problem: (form: F) => { box: string; say: string } | null;
  body: (form: F) => unknown;
  fields: (form: F, change: (patch: Partial<F>) => void, locked: boolean, rows: readonly T[]) => ReactNode;
  words: { added: string; modified: string; deleted: string; notModified: string; deleteAsk: string; clearAsk: string; saveAsk: string; needsInternet: string; inUse?: string };
  exit: () => void;
  print?: () => void;
  savedAction?: { label: string; run: (row: T) => void } | undefined;
  initial?: T | undefined;
  lookup: (form: F) => { code: string; onlyCode: boolean };
  match: (row: T, query: string) => boolean;
  onChange?: (saved: T | null, id: string) => void;
}

/** PIN offices and item groups use the same entry modes, questions and keyboard controls. */
export function Directory<T extends { id: string }, F extends object>(props: DirectoryProps<T, F>) {
  const { title, path, blank, from, words, initial, print } = props;
  const page = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(() => initial ? from(initial) : blank());
  const [saved, setSaved] = useState<T | null>(initial ?? null);
  const [editing, setEditing] = useState(false);
  const [explicitNew, setExplicitNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [question, ask] = useState<{ text: string; yes: () => void } | null>(null);
  const [said, say] = useState('');
  const [query, search] = useState('');
  const [turn, refresh] = useState(0);
  const [list, setList] = useState<PageRows<T> & { key: string; page: number }>({ key: '', rows: [], page: 0 });
  const key = JSON.stringify([query, turn]);
  const empty = props.empty(form);
  const mode: EntryMode = saved ? editing ? 'edit' : 'find' : empty && !explicitNew ? 'start' : 'new';
  const focus = (selector = '[data-box]') => focusLater(() => page.current?.querySelector<HTMLElement>(selector));
  const frozen = busy || !!question;

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const response = await api<PageRows<T>>(path + '?' + new URLSearchParams({ q: query }));
      if (stale) return;
      if (response.ok) setList({ ...response.data, key, page: 1 });
      else say(isDown(response) ? words.needsInternet : response.message);
    }, query ? 160 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [key, query, path, words.needsInternet]);

  async function more() {
    setBusy(true);
    const next = list.page + 1;
    const response = await api<PageRows<T>>(path + '?' + new URLSearchParams({ q: query, page: String(next) }));
    if (response.ok) setList({ ...response.data, rows: [...list.rows, ...response.data.rows], key, page: next });
    else say(response.message);
    setBusy(false);
  }

  function show(row: T | null, message = '', startNew = false) {
    setExplicitNew(startNew && !!props.newEntry);
    setSaved(row);
    setEditing(false);
    setForm(row ? from(row) : blank());
    say(message);
    focus(row ? message === words.added ? '[data-alt="n"]' : '[data-alt="e"]' : '[data-box]');
  }

  function leave(then: () => void) {
    if (frozen) return;
    if ((mode === 'new' && !empty) || (editing && saved && !props.same(form, saved))) ask({ text: words.clearAsk, yes: then });
    else then();
  }

  async function write(remove: boolean) {
    setBusy(true);
    const url = saved ? path + '/' + saved.id : path;
    const response = remove ? await api<null>(url, 'DELETE') : await api<T>(url, saved ? 'PUT' : 'POST', props.body(form));
    setBusy(false);
    if (!response.ok) {
      say(isDown(response) ? words.needsInternet : response.code === 'IN_USE' && words.inUse ? words.inUse : response.message);
      focus(/Post Office/i.test(response.message) ? '[data-box="postOffice"]' : '[data-box]');
      return;
    }
    const row = remove ? null : response.data;
    const id = row?.id ?? saved?.id;
    if (id) props.onChange?.(row, id);
    show(row, remove ? words.deleted : saved ? words.modified : words.added);
    search('');
    refresh((n) => n + 1);
  }

  async function find(fromButton: boolean) {
    if (frozen) return;
    const lookup = fromButton && mode === 'new' ? props.lookup(form) : null;
    const code = lookup?.code.trim();
    const text = code || query.trim();
    if (!text || (fromButton && saved && props.match(saved, text))) {
      return focusLater(() => page.current?.querySelector<HTMLInputElement>('[data-find]'), (box) => {
        if (box instanceof HTMLInputElement) box.select();
      });
    }
    // Enter can arrive before the debounced list. Never open a stale first row.
    if (code) {
      rememberFind(path, text);
      search(text);
    }
    setBusy(true);
    const reply = await api<PageRows<T>>(path + '?' + new URLSearchParams({ q: text }));
    setBusy(false);
    if (!reply.ok) return say(isDown(reply) ? words.needsInternet : reply.message);
    const matches = reply.data.rows.filter((row) => props.match(row, text));
    const row = matches.length === 1 ? matches[0] : !code && !matches.length && reply.data.rows.length === 1 ? reply.data.rows[0] : null;
    if (!row) {
      say(!reply.data.rows.length || (code && !matches.length) ? 'No matching record found' : 'Select a record from the list');
      return focus('[data-find]');
    }
    if (code && lookup?.onlyCode) show(row);
    else leave(() => show(row));
  }

  function press(button: EntryButton) {
    if (frozen) return;
    if (button === 'exit') leave(props.exit);
    if (button === 'print' && print) leave(print);
    if (button === 'find') void find(true);
    if (button === 'new' || button === 'cancel') leave(() => {
      search('');
      show(button === 'cancel' && editing ? saved : null, '', button === 'new');
    });
    if (button === 'edit' && saved) { setEditing(true); say(''); focus(); }
    if (button === 'delete' && saved) ask({ text: words.deleteAsk, yes: () => void write(true) });
    if (button === 'save' || button === 'update') {
      const issue = props.problem(form);
      if (issue) { say(issue.say); focus('[data-box="' + issue.box + '"]'); return; }
      if (saved && props.same(form, saved)) { show(saved, words.notModified); return; }
      ask({ text: saved ? 'Are you Sure To Update' : words.saveAsk, yes: () => void write(false) });
    }
  }
  useAltN(() => press('new'));
  const rows = key === list.key ? list.rows : [];
  const open = (row: T) => leave(() => show(row));
  return (
    <form ref={page} className="cinv citem master-directory" aria-label={title} autoComplete="off"
      onSubmit={(event) => { event.preventDefault(); if (editing || mode === 'new') press(editing ? 'update' : 'save'); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !frozen && !print) { event.preventDefault(); press('exit'); }
        if (event.key === 'Enter' && !event.defaultPrevented && event.target === page.current?.querySelector('[data-last]')) {
          event.preventDefault(); focus(SAVE_BUTTON);
        } else enterAdvances(event);
      }}>
      <div className="cinv-left">
        <section className="cbox chead">
          <h2 className="ccap">{mode === 'new' && props.newEntry ? props.newEntry.title : title}</h2>
          <div className="cpm-grid">{props.fields(form, (patch) => setForm((old) => ({ ...old, ...patch })), mode === 'find' || frozen, rows)}</div>
        </section>
        <div className="csay min-h-6" role="status">{said || (explicitNew && empty && props.newEntry?.hint)}</div>
      </div>
      <ButtonColumn mode={mode} busy={frozen} onPress={press} skip={['n']} without={print ? [] : ['print']} also={print && mode === 'start' ? ['print'] : []} />
      <div className="citem-list">
        <div className="cparties-find flex items-center gap-3">
          <FindInput scope={path} live className="cfield" data-find data-enter-skip aria-label={'Search ' + title} placeholder="Search" maxLength={print ? 60 : 40}
            value={query} disabled={busy} onText={search}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              void find(false);
            }} />
          <span>Double-click or press Enter to open</span>
          {props.savedAction && saved && !editing && (
            <button type="button" className="cdialog-btn ml-auto" data-saved-action disabled={frozen}
              onClick={() => props.savedAction?.run(saved)}>{props.savedAction.label}</button>
          )}
        </div>
        <div className="citem-scroll">
          <DirectoryGrid rows={rows} columns={props.columns} cells={props.cells} selected={saved?.id} open={open} />
          {list.key === key && !rows.length && <div className="bg-white p-2">No records found</div>}
          {list.key === key && list.hasMore && <button type="button" className="csmall" disabled={busy} onClick={() => void more()}>More</button>}
        </div>
      </div>
      <ConfirmDialog text={question?.text ?? null} onNo={() => ask(null)} onYes={() => { ask(null); question?.yes(); }} />
    </form>
  );
}
