'use client';

import { useEffect, useState } from 'react';
import { api, isDown } from '@/lib/api-client';
import { shortBillNo } from '@/lib/classic-entry';
import { SAY } from '@/lib/entry-mode';
import { decimalToPaise, formatPaise } from '@/lib/money';
import type { BillsFound, FoundBill } from '@/lib/schemas/home';

/**
 * Durga's list of bills on the right of the invoice while one is looked for (step 2b): newest first;
 * its box finds by number, party or P.O. (find_bills). Double-click or Enter opens a bill. From the
 * cloud only: old bills are not kept on this PC.
 */
export function BillList({ query, onQuery, picked, onPick, today }: {
  query: string;
  onQuery: (query: string) => void;
  picked: string | null;
  onPick: (bill: FoundBill) => void;
  today: string;
}) {
  const [rows, setRows] = useState<FoundBill[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void api<BillsFound>(`/api/invoices?q=${encodeURIComponent(query.trim())}`).then((reply) => {
        if (left) return;
        if (reply.ok) {
          setRows(reply.data.rows);
          setSaid(reply.data.rows.length === 0 ? SAY.noBills : null);
        } else setSaid(isDown(reply) ? SAY.needsInternet : reply.message);
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [query]);
  return (
    <div className="cparties cbills">
      <div className="cparties-find">
        <input aria-label="Find a bill" placeholder="Find a bill: number or party" data-enter-skip className="cfield" value={query} onChange={(event) => onQuery(event.target.value)} />
      </div>
      <table className="ctable">
        <thead><tr><th>Bill No.</th><th>Date</th><th>Party Name</th><th className="cnum">Net Amt</th></tr></thead>
        <tbody>
          {rows.map((bill) => (
            <tr
              key={bill.id} tabIndex={0} aria-selected={bill.id === picked} className={bill.cancelled ? 'cgone' : undefined}
              onDoubleClick={() => onPick(bill)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                onPick(bill);
              }}
            >
              <td>{bill.cancelled ? <><span aria-hidden="true">✕ </span><span className="sr-only">Cancelled: </span></> : null}{shortBillNo(bill.invoice_no, today)}</td>
              <td>{bill.invoice_date.slice(8, 10)}-{bill.invoice_date.slice(5, 7)}</td>
              <td className="cname">{bill.customer.toUpperCase()}</td>
              <td className="cnum">{formatPaise(decimalToPaise(bill.grand_total))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </div>
  );
}
