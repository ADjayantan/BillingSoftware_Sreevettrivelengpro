import type { KeyboardEvent } from 'react';

export interface RowColumn {
  head: string;
  /** Figures: to the right. */
  num?: boolean;
}

export interface TableRow<K extends string> {
  key: K;
  cells: readonly string[];
  /** Cancelled: struck through. */
  gone?: boolean;
  title?: string | undefined;
}

/**
 * Durga's grids and lists: her columns, a row chosen blue. Double-click or Enter opens a row, the arrows
 * go up and down them, and where a row may go (a line being typed) the Delete key takes it away.
 */
export function RowTable<K extends string>({ columns, rows, picked = null, onOpen, onRemove, className }: {
  columns: readonly RowColumn[];
  rows: readonly TableRow<K>[];
  picked?: K | null;
  onOpen: (key: K) => void;
  onRemove?: ((key: K) => void) | undefined;
  className?: string;
}) {
  function onKey(event: KeyboardEvent<HTMLTableRowElement>, key: K): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter') onOpen(key);
    else if (event.key === 'Delete' && onRemove) onRemove(key);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const next = event.key === 'ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
      if (next instanceof HTMLElement) next.focus();
    } else return;
    event.preventDefault();
  }
  return (
    <table className={className ? `ctable ${className}` : 'ctable'}>
      <thead><tr>{columns.map(({ head, num }) => <th key={head} className={num ? 'cnum' : undefined}>{head}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ key, cells, gone, title }) => (
          <tr key={key} tabIndex={0} aria-selected={key === picked} className={gone ? 'cgone' : undefined} title={title} onDoubleClick={() => onOpen(key)} onKeyDown={(event) => onKey(event, key)}>
            {cells.map((cell, i) => <td key={columns[i]?.head} className={columns[i]?.num ? 'cnum' : undefined}>{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
