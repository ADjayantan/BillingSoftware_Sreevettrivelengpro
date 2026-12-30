'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { api, isDown, type ApiResult } from '@/lib/api-client';
import { altLetter } from '@/lib/classic-keys';
import { istDate } from '@/lib/india';
import { durgaDate, type ReportDoc } from '@/lib/report-doc';
import { chooseFor, formProblem, listOf, reportPath, startForm, withChoices, type InvoiceForm, type PendingForm, type RangeForm, type ReportForm } from '@/lib/report-form';
import { BILL_KINDS, REPORT_SAY, REPORTS, SELECTIONS, type Choice, type ListName, type ReportName } from '@/lib/report-words';
import { MasterResults } from './master-results';
import { ReportPages } from './report-pages';

/** Exactly one page rule while a report screen is open: A4, no margin; the drawing has its own. */
const PAGE_RULE = '@page { size: A4 portrait; margin: 0; }';

type ButtonId = 'screen' | 'print' | 'pdf' | 'exit';
/** Durga's buttons in her order, each with its underlined Alt letter. */
const BUTTONS: readonly { id: ButtonId; label: string; key: string }[] = [
  { id: 'screen', label: 'Screen', key: 's' },
  { id: 'print', label: 'Print', key: 'p' },
  { id: 'pdf', label: 'PDF', key: 'd' },
  { id: 'exit', label: 'Exit', key: 'x' },
];

/** A list in name order shows the name first; the others their number or code first. */
const BY_NAME: readonly ListName[] = ['parties-name', 'items-name'];
const SINGLE_VALUE: readonly ListName[] = ['order-modes', 'locations', 'pincode', 'post_office', 'taluk', 'district'];
const choiceText = (list: ListName, { code, name }: Choice): string =>
  SINGLE_VALUE.includes(list) ? code : BY_NAME.includes(list) ? `${name} (${code})` : `${code} - ${name}`;

/** Where the cursor goes for each of Durga's sentences. */
const PLACE: Partial<Record<string, string>> = {
  [REPORT_SAY.details]: 'from',
  [REPORT_SAY.order]: 'from',
  [REPORT_SAY.party]: 'party',
  [REPORT_SAY.parties]: 'all',
};

const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? REPORT_SAY.needsInternet : reply.message);
const readList = (list: ListName): Promise<ApiResult<{ choices: Choice[] }>> => api<{ choices: Choice[] }>(`/api/reports/choices?list=${list}`);
/** The list the boxes take their choices from: Report For's, or the parties of the money reports. */
const listFor = (name: ReportName, form: ReportForm): ListName | null => (form.kind === 'range' ? listOf(name, form.for) : 'parties-name');

/** The report as a file, as the month book is saved (books/view.tsx): null, or what went wrong. */
async function download(path: string, file: string): Promise<string | null> {
  try {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) {
      const reply = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      return reply?.error?.message ?? REPORT_SAY.needsInternet;
    }
    const address = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = address;
    link.download = file;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
    return null;
  } catch {
    return REPORT_SAY.needsInternet;
  }
}

/**
 * One of Durga's report screens (specs/durga-report-plan.md, task 6): her band of boxes and buttons over
 * her report window. Screen (Alt+S) asks the cloud for the report and draws its pages; Print (Alt+P)
 * prints them, reading again first if the boxes changed; PDF (Alt+D, Payment Pending) saves the same pages
 * as a file; Exit (Alt+X) goes Home. The boxes are checked here in Durga's words and again by the route.
 * Nothing is added up here: the pages hold the server's words and figures.
 */
export default function ClassicReport({ name }: { name: ReportName }) {
  const screen = REPORTS[name];
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const [today] = useState(() => istDate(new Date()));
  const [form, setForm] = useState<ReportForm>(() => startForm(name, today));
  const [lists, setLists] = useState<Partial<Record<ListName, readonly Choice[]>>>({});
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  /** The address of the report shown: Print reads it again only if the boxes changed since. */
  const [shownAt, setShownAt] = useState<string | null>(null);
  /** Raised for each report shown, so its window starts again at the first page. */
  const [shown, setShown] = useState(0);
  const [itemGroup, setItemGroup] = useState('');
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Print pressed for a report not shown yet: it prints once its pages are drawn. */
  const printing = useRef(false);
  const request = useRef(0);
  const asking = useRef(new Set<ListName>());

  const list = listFor(name, form);
  const choices = list === null ? undefined : lists[list];
  /** From and To of a list wait for it, then start at its first and last entry. */
  const filled: ReportForm = form.kind === 'range' && choices ? withChoices(form, choices) : form;

  useEffect(() => {
    if (list === null || lists[list] || asking.current.has(list)) return;
    asking.current.add(list);
    void readList(list).then((reply) => {
      asking.current.delete(list);
      if (reply.ok) setLists((old) => ({ ...old, [list]: reply.data.choices }));
      else setSay(failed(reply));
    });
  }, [list, lists]);

  // The screen's buttons take their Alt letters before the menu bar (data-alt), as Durga's do.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const letter = altLetter(event);
      const button = letter === null ? null : page.current?.querySelector<HTMLButtonElement>(`.crpt-btns [data-alt="${letter}"]`);
      if (!button) return;
      event.preventDefault();
      button.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Print pressed before the report was shown: now that its pages are drawn.
  useEffect(() => {
    if (!printing.current) return;
    printing.current = false;
    window.print();
  }, [doc]);

  const stop = (problem: string): void => {
    setSay(problem);
    const box = form.kind === 'pending' && problem === REPORT_SAY.details ? 'on' : PLACE[problem];
    page.current?.querySelector<HTMLElement>(`[data-box="${box}"]`)?.focus();
  };

  /** The boxes as the report is asked for, the list waited for; null when Durga has something to say. */
  const ready = async (): Promise<ReportForm | null> => {
    let found = choices;
    if (list !== null && !found) {
      const reply = await readList(list);
      if (!reply.ok) {
        setSay(failed(reply));
        return null;
      }
      found = reply.data.choices;
      setLists((old) => ({ ...old, [list]: reply.data.choices }));
    }
    const asked = form.kind === 'range' && found ? withChoices(form, found) : form;
    const problem = formProblem(name, asked, found ?? []);
    if (problem) {
      stop(problem);
      return null;
    }
    return asked;
  };

  const readReport = async (path: string, id: number, thenPrint: boolean): Promise<void> => {
    const reply = await api<{ doc: ReportDoc }>(path);
    if (request.current !== id) return;
    setBusy(false);
    if (!reply.ok) {
      setSay(failed(reply));
      return;
    }
    setSay(null);
    printing.current = thenPrint;
    setDoc(reply.data.doc);
    setShownAt(path);
    setShown((count) => count + 1);
  };

  const show = async (thenPrint: boolean): Promise<void> => {
    const id = ++request.current;
    const asked = await ready();
    if (!asked || request.current !== id) return;
    setBusy(true);
    setSay(null);
    await readReport(reportPath(name, asked), id, thenPrint);
  };

  // Make the two directories searchable as soon as their range is known.
  const master = name === 'item-master' || name === 'party-master';
  const masterPath = master && !formProblem(name, filled, choices ?? []) ? reportPath(name, filled) : null;
  useEffect(() => {
    if (masterPath) void readReport(masterPath, ++request.current, false);
  }, [masterPath]);

  const pdf = async (): Promise<void> => {
    const asked = await ready();
    if (!asked) return;
    setBusy(true);
    setSay(null);
    const problem = await download(reportPath(name, asked, 'pdf'), `${screen.name} ${durgaDate(today).replaceAll('/', '-')}.pdf`);
    setBusy(false);
    if (problem) setSay(problem);
  };

  const press = (id: ButtonId): void => {
    if (id === 'exit') {
      router.push('/home');
      return;
    }
    if (busy) return;
    if (id === 'screen') void show(false);
    else if (id === 'pdf') void pdf();
    else if (doc !== null && shownAt === reportPath(name, filled)) window.print();
    else void show(true);
  };

  const ink = screen.ink === 'black' ? 'crpt-label crpt-black' : 'crpt-label';
  const [fromWord, toWord] = screen.labels === 'details' ? ['From Details', 'To Details'] : ['From', 'To'];

  /** Report For, From and To: two dates, two entries of a list, or nothing to choose (every one). */
  const rangeBoxes = (range: RangeForm): ReactNode => {
    const datesOnly = screen.reportFor.length === 1;
    const option = screen.reportFor.find(({ label }) => label === range.for);
    const end = (which: 'from' | 'to', word: string): ReactNode => {
      const set = (value: string): void => setForm(which === 'from' ? { ...range, from: value } : { ...range, to: value });
      return (
        <>
          <label className={ink} htmlFor={`r-${which}`}>{word}</label>
          {option?.details === 'date' ? (
            <input id={`r-${which}`} className="cfield" data-box={which} autoFocus={datesOnly && which === 'from'} type="date" value={range[which]} onChange={(event) => set(event.target.value)} />
          ) : (
            <select id={`r-${which}`} className="cfield" data-box={which} disabled={option?.details !== 'list'} value={range[which]} onChange={(event) => set(event.target.value)}>
              {list !== null && choices?.map((choice) => <option key={choice.id} value={choice.id}>{choiceText(list, choice)}</option>)}
            </select>
          )}
        </>
      );
    };
    return (
      <div className={datesOnly ? 'crpt-boxes crpt-dates' : 'crpt-boxes'}>
        {!datesOnly && <>
          <label className={ink} htmlFor="r-for">Report For</label>
          <select id="r-for" className="cfield" data-box="for" autoFocus value={range.for} onChange={(event) => setForm(chooseFor(name, event.target.value, today))}>
            {screen.reportFor.map(({ label }) => <option key={label}>{label}</option>)}
          </select>
        </>}
        {end('from', fromWord)}
        {end('to', toWord)}
      </div>
    );
  };

  /** Payment Pending: Mode, Date, and Durga's blue grid of parties to tick (All, or some). */
  const pendingBoxes = (pending: PendingForm): ReactNode => {
    const all = choices ?? [];
    const ticked = new Set(pending.parties === 'all' ? all.map(({ code }) => code) : pending.parties);
    const tick = (code: string): void => {
      const next = new Set(ticked);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      const codes = all.filter((one) => next.has(one.code)).map((one) => one.code);
      setForm({ ...pending, parties: all.length > 0 && codes.length === all.length ? 'all' : codes });
    };
    return (
      <div className="crpt-pending">
        <div className="crpt-left">
          <label className="crpt-redbox" htmlFor="r-mode">Mode</label>
          <select id="r-mode" className="cfield" data-box="mode" autoFocus value={pending.mode} onChange={(event) => setForm({ ...pending, mode: event.target.value === 'labour' ? 'labour' : 'sales' })}>
            {BILL_KINDS.map(([label, value]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label className={ink} htmlFor="r-on">Date</label>
          <input id="r-on" className="cfield" data-box="on" type="date" value={pending.on} onChange={(event) => setForm({ ...pending, on: event.target.value })} />
        </div>
        <div className="crpt-grid">
          <table className="ctable">
            <thead>
              <tr>
                <th className="crpt-tick">
                  <label>
                    <input type="checkbox" data-box="all" checked={pending.parties === 'all'} onChange={() => setForm({ ...pending, parties: pending.parties === 'all' ? [] : 'all' })} /> All
                  </label>
                </th>
                <th>Code</th>
                <th>Party Name</th>
              </tr>
            </thead>
            <tbody>
              {all.map((choice) => (
                <tr key={choice.id}>
                  <td className="crpt-tick">
                    <input type="checkbox" data-enter-skip aria-label={choice.name} checked={ticked.has(choice.code)} onChange={() => tick(choice.code)} />
                  </td>
                  <td>{choice.code}</td>
                  <td>{choice.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  /** Payment Register Invoice Wise: Report For, Selection Mode and Party Name under Durga's red labels, and the dates. */
  const invoiceBoxes = (invoice: InvoiceForm): ReactNode => (
    <div className="crpt-inv">
      <div className="crpt-stack">
        <label className="crpt-redbox" htmlFor="r-for">Report For</label>
        <select id="r-for" className="cfield" data-box="for" autoFocus value={invoice.for} onChange={(event) => setForm({ ...invoice, for: event.target.value === 'labour' ? 'labour' : 'sales' })}>
          {BILL_KINDS.map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="crpt-stack">
        <label className="crpt-redbox" htmlFor="r-selection">Selection Mode</label>
        <select id="r-selection" className="cfield" data-box="selection" value={invoice.selection} onChange={(event) => setForm({ ...invoice, selection: event.target.value === 'selection' ? 'selection' : 'all' })}>
          {SELECTIONS.map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="crpt-stack crpt-party">
        <label className="crpt-redbox" htmlFor="r-party">Party Name</label>
        <select id="r-party" className="cfield" data-box="party" disabled={invoice.selection === 'all'} value={invoice.party} onChange={(event) => setForm({ ...invoice, party: event.target.value })}>
          <option value="" />
          {choices?.map((choice) => <option key={choice.id} value={choice.id}>{choiceText('parties-name', choice)}</option>)}
        </select>
      </div>
      <div className="crpt-pair">
        <label className={ink} htmlFor="r-from">Date From</label>
        <input id="r-from" className="cfield" data-box="from" type="date" value={invoice.from} onChange={(event) => setForm({ ...invoice, from: event.target.value })} />
      </div>
      <div className="crpt-pair">
        <label className={ink} htmlFor="r-to">Date To</label>
        <input id="r-to" className="cfield" data-box="to" type="date" value={invoice.to} onChange={(event) => setForm({ ...invoice, to: event.target.value })} />
      </div>
    </div>
  );

  return (
    <form
      ref={page} className="crpt" data-report={name} data-look={screen.look} aria-label={screen.name} noValidate onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        press('screen');
      }}
    >
      <style>{PAGE_RULE}</style>
      <div className={screen.look === 'band' ? 'crpt-band' : 'crpt-band crpt-plain'}>
        {screen.heading && <h2 className="crpt-title">{screen.heading}</h2>}
        <div className="crpt-row">
          {filled.kind === 'pending' ? pendingBoxes(filled) : filled.kind === 'invoice' ? invoiceBoxes(filled) : rangeBoxes(filled)}
          <div className={screen.buttons === 'plain' ? 'crpt-btns crpt-btns-plain' : 'crpt-btns'} role="group" aria-label="Buttons">
            {BUTTONS.filter(({ id }) => (id === 'pdf' ? screen.pdf : id === 'exit' ? screen.exit : true)).map(({ id, label, key }) => {
              const at = label.toLowerCase().indexOf(key);
              return (
                <button
                  key={id} type={id === 'screen' ? 'submit' : 'button'} className={`crpt-btn crpt-${id}`} data-alt={key} disabled={busy && id !== 'exit'}
                  onClick={id === 'screen' ? undefined : () => press(id)}
                >
                  <span>{label.slice(0, at)}<u>{label.charAt(at)}</u>{label.slice(at + 1)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {master && filled.kind === 'range' ? (
        <MasterResults key={masterPath ?? filled.for} name={name} reportFor={filled.for} shown={shown} group={itemGroup} selectGroup={setItemGroup}
          doc={masterPath && masterPath === shownAt ? doc : null} busy={busy || (!!masterPath && shownAt !== masterPath && !say)}
          say={say ?? (choices?.length === 0 ? REPORT_SAY.none : choices && !masterPath ? formProblem(name, filled, choices) : null)} />
      ) : <ReportPages key={shown} doc={doc} busy={busy} say={say} />}
    </form>
  );
}
