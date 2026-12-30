/**
 * A report as it is printed (specs/durga-report-plan.md): its head, its columns and its rows, every
 * figure already words. The report builders make it from what the database gave, adding up only
 * with billing-math; report-sheets.ts draws it. The screen gets it as JSON. Pure.
 */

export interface ReportColumn {
  head: string;
  /** Its share of the page's width: the shares of a report add up to 100. */
  width: number;
  align: 'left' | 'right';
  /** A long text goes on to a second and a third line instead of getting smaller. */
  wrap?: boolean;
}

export interface ReportRow {
  /** Item Master only. The group is a filter, not a printed column. */
  itemGroup?: string | null;
  /** One text per column. A group's heading and a note have one, across the whole row. */
  cells: readonly string[];
  /**
   * group: the party or item above its rows, kept on the page of the first of them; total: the
   * sums of a group; grand: the sums of the report; note: a sentence across the row.
   */
  tone?: 'group' | 'total' | 'grand' | 'note';
  /** CANCELLED or DELETED: listed and not counted. The word stands in red where its figures would be. */
  mark?: string;
}

export interface ReportDoc {
  /** Item and Party Master use a ruled table. Transaction reports keep their grouped layout. */
  layout?: 'master-table';
  itemGroups?: readonly { id: string; label: string }[];
  title: string;
  company: { name: string; address: string | null };
  /** What was asked for, as in 'INVOICE DATE From 01/12/2026 To 07/12/2026'. */
  scope: string;
  /** The day it was made, in India, as Durga writes it. */
  printed: string;
  columns: readonly ReportColumn[];
  rows: readonly ReportRow[];
  /** Sentences after the last row. */
  notes: readonly string[];
}

/** '2026-12-07' → '07/12/2026', as Durga writes a date. */
export const durgaDate = (isoDate: string): string => isoDate.slice(0, 10).split('-').reverse().join('/');
