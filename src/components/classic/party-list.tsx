'use client';

import { FindInput } from '@/components/find-input';
import { useEffect, useState } from 'react';
import { searchCustomers } from '@/lib/master-search';
import type { Customer } from '@/lib/schemas/masters';

/**
 * Durga's party list on the right of an entry screen: Code | Party Name; double-click or Enter
 * picks. From the cloud, or from this PC's copy when the cloud cannot be reached (searchCustomers),
 * where a typed code finds its party first. A party saved only on this PC has no code yet.
 */
export function PartyList({ picked, onPick, className }: {
  picked: string | null;
  onPick: (customer: Customer) => void;
  /** A screen's own place for the list (Payment Entry: beside the head and the payments list). */
  className?: string;
}) {
  const [find, setFind] = useState('');
  const [rows, setRows] = useState<Customer[]>([]);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void searchCustomers(find.trim()).then((found) => {
        if (!left) setRows(found.map((option) => option.value));
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [find]);
  return (
    <div className={className ? `cparties ${className}` : 'cparties'}>
      <div className="cparties-find">
        <FindInput scope="parties" live aria-label="Find a party" placeholder="Find a party" data-enter-skip className="cfield" value={find} onText={(text) => setFind(text.toUpperCase())} />
      </div>
      <table className="ctable ccodes">
        <thead><tr><th>Code</th><th>Party Name</th></tr></thead>
        <tbody>
          {rows.map((customer) => (
            <tr
              key={customer.id} tabIndex={0} aria-selected={customer.id === picked} title={customer.name}
              onDoubleClick={() => onPick(customer)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                onPick(customer);
              }}
            >
              <td>{customer.party_code ?? ''}</td>
              <td>{customer.name.toUpperCase()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
