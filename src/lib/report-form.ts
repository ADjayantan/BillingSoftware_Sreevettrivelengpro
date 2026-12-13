/**
 * What the boxes of Durga's report screens hold, what is wrong with them in Durga's words, and
 * the address that asks for the report (specs/durga-report-plan.md). Pure, and loaded only by
 * the report screens.
 */
import { REPORT_SAY, REPORTS, type Choice, type ListName, type ReportFor, type ReportName } from './report-words';

/** Report For, From and To. From and To are dates, or ids of the choice's list, or empty. */
export interface RangeForm {
  kind: 'range';
  for: string;
  from: string;
  to: string;
}

/** Payment Pending: Mode, Date, and the codes of the parties ticked ('all' when All is). */
export interface PendingForm {
  kind: 'pending';
  mode: 'sales' | 'labour';
  on: string;
  parties: 'all' | readonly string[];
}

/** Payment Register Invoice Wise: Report For, Selection Mode, Party Name, Date From, Date To. */
export interface InvoiceForm {
  kind: 'invoice';
  for: 'sales' | 'labour';
  selection: 'all' | 'selection';
  party: string;
  from: string;
  to: string;
}

export type ReportForm = RangeForm | PendingForm | InvoiceForm;

const optionOf = (name: ReportName, label: string): ReportFor | undefined => REPORTS[name].reportFor.find((option) => option.label === label);
const monthStart = (today: string): string => `${today.slice(0, 8)}01`;
const isDate = (text: string): boolean =>
  /^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text) && new Date(text).toISOString().slice(0, 10) === text;

/** The list a choice of Report For takes its From and To from, if any. */
export const listOf = (name: ReportName, label: string): ListName | null => optionOf(name, label)?.list ?? null;

/** Report For changed: dates start at the 1st of the month and today, a list starts empty. */
export function chooseFor(name: ReportName, label: string, today: string): RangeForm {
  return optionOf(name, label)?.details === 'date'
    ? { kind: 'range', for: label, from: monthStart(today), to: today }
    : { kind: 'range', for: label, from: '', to: '' };
}

/** A list arrived: an empty From takes its first entry, an empty To its last. */
export const withChoices = (form: RangeForm, choices: readonly Choice[]): RangeForm => ({
  ...form,
  from: form.from || (choices[0]?.id ?? ''),
  to: form.to || (choices.at(-1)?.id ?? ''),
});

/** A screen as it opens: ready to show, the date choice where there is one. */
export function startForm(name: ReportName, today: string): ReportForm {
  const { kind, reportFor } = REPORTS[name];
  if (kind === 'pending') return { kind, mode: 'sales', on: today, parties: 'all' };
  if (kind === 'invoice') return { kind, for: 'sales', selection: 'all', party: '', from: monthStart(today), to: today };
  const first = reportFor.find((option) => option.details === 'date') ?? reportFor[0];
  return chooseFor(name, first?.label ?? '', today);
}

const dates = (from: string, to: string): string | null =>
  !isDate(from) || !isDate(to) ? REPORT_SAY.details : from > to ? REPORT_SAY.order : null;

/** What stops the report, in Durga's words; null when it can be shown. `choices`: the list of From and To. */
export function formProblem(name: ReportName, form: ReportForm, choices: readonly Choice[] = []): string | null {
  if (form.kind === 'pending') return !isDate(form.on) ? REPORT_SAY.details : form.parties === 'all' || form.parties.length > 0 ? null : REPORT_SAY.parties;
  if (form.kind === 'invoice') return form.selection === 'selection' && !form.party ? REPORT_SAY.party : dates(form.from, form.to);
  const option = optionOf(name, form.for);
  if (!option) return REPORT_SAY.details;
  if (option.details === 'none') return null;
  if (option.details === 'date') return dates(form.from, form.to);
  const from = choices.findIndex((choice) => choice.id === form.from);
  const to = choices.findIndex((choice) => choice.id === form.to);
  return from < 0 || to < 0 ? REPORT_SAY.details : from > to ? REPORT_SAY.order : null;
}

/** The report route's address for these boxes; `as: 'pdf'` asks for the file. */
export function reportPath(name: ReportName, form: ReportForm, as?: 'pdf'): string {
  const query = new URLSearchParams();
  const put = (values: Record<string, string>): void => {
    for (const [key, value] of Object.entries(values)) query.set(key, value);
  };
  if (form.kind === 'pending') {
    put({ mode: form.mode, on: form.on, parties: form.parties === 'all' ? 'all' : form.parties.join(',') });
  } else if (form.kind === 'invoice') {
    put({ for: form.for, selection: form.selection, ...(form.selection === 'selection' ? { party: form.party } : {}), from: form.from, to: form.to });
  } else {
    put({ for: form.for, ...(optionOf(name, form.for)?.details === 'none' ? {} : { from: form.from, to: form.to }) });
  }
  if (as) query.set('as', as);
  return `/api/reports/${name}?${query.toString()}`;
}
