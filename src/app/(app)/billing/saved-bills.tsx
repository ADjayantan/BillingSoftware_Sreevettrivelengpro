import { RowTable, type RowColumn } from '@/components/classic/row-table';
import { useFound } from '@/components/classic/use-found';
import { billRowCells } from '@/lib/classic-entry';
import { SAY } from '@/lib/entry-mode';
import type { FoundBill } from '@/lib/schemas/home';

const BILLS: readonly RowColumn[] = [{ head: 'Type' }, { head: 'Inv No' }, { head: 'Date' }, { head: 'Code' }, { head: 'Party Name' }, { head: 'Grand Total', num: true }, { head: 'Net Amount', num: true }];

/** Durga's list of saved bills at the bottom, the newest first, or those Find looks for; a cancelled one struck through. */
export function SavedBills({ q, turn, today, onOpen }: { q: string; turn: number; today: string; onOpen: (row: FoundBill) => void }) {
  const { q: asked, rows, said } = useFound<FoundBill>('/api/invoices', q, turn, { needsInternet: SAY.needsInternet, none: SAY.noBills });
  return (
    <section className="cord-foot cord-list" data-q={asked} aria-label="Saved bills">
      <RowTable
        columns={BILLS} rows={rows.map((row) => ({ key: row.id, cells: billRowCells(row, today), gone: row.cancelled, title: row.invoice_no }))}
        onOpen={(id) => {
          const row = rows.find((one) => one.id === id);
          if (row) onOpen(row);
        }}
      />
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </section>
  );
}
