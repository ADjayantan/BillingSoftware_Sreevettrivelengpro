'use client';

import { useEffect, useRef } from 'react';
import { composePartyAddress, type PartyForm } from '@/lib/party-form';
import type { Customer } from '@/lib/schemas/masters';

export interface Comparison {
  candidates: Customer[];
  conflict?: 'code' | 'gstin';
  saveSeparate?: () => void;
  back: () => void;
}

/** A match is a question for the operator. A party code or GST match can only be opened. */
export function PartyComparison({ draft, comparison, open }: {
  draft: PartyForm;
  comparison: Comparison;
  open: (party: Customer) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const { candidates, saveSeparate, back } = comparison;
  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [comparison]);
  return (
    <dialog className="cdialog w-[min(760px,95vw)]" ref={box} aria-label="Compare parties"
      onCancel={(e) => { e.preventDefault(); back(); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'n' || e.key === 'N') back();
        if ((e.key === 'y' || e.key === 'Y') && !e.repeat) saveSeparate?.();
      }}>
      <p className="font-bold">{saveSeparate ? 'Possible duplicate. Is this a separate party?' : `This ${comparison.conflict === 'code' ? 'party code' : 'GST No'} already exists. No new party was saved.`}</p>
      <div className="mx-4 max-h-[58vh] overflow-auto">
        {candidates.map((party) => {
          const fields = [
            ['Party code', draft.code || 'Auto on Save', party.party_code],
            ['Name', draft.name, party.name],
            ['GST No', draft.gstin, party.gstin],
            ['Phone', draft.phone, party.phone],
            ['Mobile', draft.mobile, party.mobile],
            ['Address', composePartyAddress(draft), party.address],
          ];
          return (
            <table key={party.id} className="mb-3 w-full table-fixed border-collapse bg-white text-left text-[14px]">
              <thead className="bg-[#caf7cb]"><tr>
                <th className="w-28 p-2">Details</th><th className="p-2">New entry</th>
                <th className="p-2">Existing party{party.is_active ? '' : ' (inactive)'}</th>
              </tr></thead>
              <tbody>{fields.map(([label, typed, saved]) => (
                <tr key={label} className="border-b border-[#ddd] align-top">
                  <th className="px-2 py-1">{label}</th>
                  <td className="px-2 py-1 whitespace-pre-line [overflow-wrap:anywhere]">{typed || '—'}</td>
                  <td className="px-2 py-1 whitespace-pre-line [overflow-wrap:anywhere]">{saved || '—'}</td>
                </tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={3} className="p-2 text-right">
                <button type="button" className="cursor-pointer text-blue-800 underline" onClick={() => open(party)}>
                  Open {party.party_code || 'existing party'}
                </button>
              </td></tr></tfoot>
            </table>
          );
        })}
      </div>
      <div className="cdialog-btns">
        <button type="button" className="cdialog-btn" autoFocus onClick={back}>Go back</button>
        {saveSeparate && <button type="button" className="cursor-pointer border border-green-900 bg-green-800 px-4 text-white" onClick={saveSeparate}>
          Yes, save separately
        </button>}
      </div>
    </dialog>
  );
}
