/** Durga's Invoice Print and DC Print: the boxes and their checks, shared with the server. */
export type BatchKind = 'invoice' | 'challan';
export const COPY_TYPES = ['original', 'duplicate', 'triplicate', 'extra', 'all'] as const;
export type CopyType = (typeof COPY_TYPES)[number];
export const COPY_LABELS: Readonly<Record<CopyType, string>> = {
  original: 'Original', duplicate: 'Duplicate', triplicate: 'Triplicate', extra: 'Extra Copy', all: 'All copies',
};
export interface PrintChoice {
  id: string;
  number: string;
  date: string;
  year: string;
  seq: number;
  type: 'supply' | 'job_work' | null;
}
export interface BatchForm {
  type: 'supply' | 'job_work';
  from: string;
  to: string;
  paper: 'a4' | 'a5';
  copies: CopyType;
}
export const MAX_PRINT_BATCH = 100;
export const BATCH_SAY = {
  start: 'Check Starting No',
  end: 'Check Ending No',
  order: 'From is after To',
  year: 'Choose From and To in the same financial year',
  invoice: 'No invoice found for this Type of Invoice',
  challan: 'DC Entry Not Found',
  many: `Choose a shorter range: at most ${MAX_PRINT_BATCH} entries can print together`,
} as const;

export const printChoicesFor = (kind: BatchKind, type: BatchForm['type'], rows: readonly PrintChoice[]): PrintChoice[] =>
  rows.filter((row) => kind === 'challan' || row.type === type).sort((a, b) => a.year.localeCompare(b.year) || a.seq - b.seq);

/** Return from a preview with the same boxes; unavailable numbers use today's choices. */
export function startBatchForm(kind: BatchKind, choices: readonly PrintChoice[], initial: Partial<BatchForm> = {}): BatchForm {
  const type = initial.type ?? 'supply';
  const rows = printChoicesFor(kind, type, choices);
  const selected = (id: string | undefined) => rows.find((row) => row.id === id)?.id;
  return {
    type,
    from: selected(initial.from) ?? rows[0]?.id ?? '',
    to: selected(initial.to) ?? rows.at(-1)?.id ?? '',
    copies: initial.copies ?? 'original',
    paper: initial.paper ?? 'a4',
  };
}

export function batchFormPath(kind: BatchKind, form: BatchForm): string {
  return `${kind === 'challan' ? '/dc-print' : '/invoice-print'}?${new URLSearchParams({ ...form })}`;
}

/** A selected end is checked too; no reversed range or second year's bills can slip into the job. */
export function printRangeProblem(kind: BatchKind, from: PrintChoice | undefined, to: PrintChoice | undefined): string | null {
  if (!from) return BATCH_SAY.start;
  if (!to) return BATCH_SAY.end;
  if (from.year !== to.year) return BATCH_SAY.year;
  if (kind === 'invoice' && from.type !== to.type) return BATCH_SAY.invoice;
  return from.seq > to.seq ? BATCH_SAY.order : null;
}

/** The installed PC app already prints this path. One page holds the whole range, as one job. */
export function batchPrintPath(kind: BatchKind, form: BatchForm, print: boolean): string {
  const query = new URLSearchParams({ batchTo: form.to, paper: form.paper, copies: form.copies, docs: 'invoice' });
  if (kind === 'challan') query.set('challan', '1');
  if (print) query.set('auto', '1');
  return `/invoices/${encodeURIComponent(form.from)}/print?${query}`;
}
