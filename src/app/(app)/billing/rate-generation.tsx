'use client';

import { useState, type KeyboardEvent } from 'react';
import { cursorTo } from '@/components/classic/focus-later';
import { isEnter } from '@/components/enter-advance';
import { rateOfLength } from '@/lib/billing-math';
import { formatPaise, rateText, trimZeros } from '@/lib/money';
import type { StudItem } from '@/lib/schemas/masters';

/**
 * Durga's Rate Generation, over the grid (Alt+R): a rate for each mm of the item's length, less a discount.
 * Her screen shows no formula; Rate × Length less Disc % is ours (specs/durga-order-plan.md).
 */
export function RateGeneration({ stud, oldRate, onModify, onClose }: {
  stud: Pick<StudItem, 'diameter_mm' | 'length_mm'>;
  oldRate: string;
  /** The new rate in paise; null when there is none to take. */
  onModify: (rate: number | null) => void;
  onClose: () => void;
}) {
  const [rate, setRate] = useState('');
  const [disc, setDisc] = useState('');
  const newRate = rateOfLength({ rate: rate.trim(), length_mm: stud.length_mm ?? '', discount_percent: disc.trim() || '0' });
  const enterTo = (selector: string) => (event: KeyboardEvent): void => {
    if (!isEnter(event)) return;
    event.preventDefault();
    cursorTo(selector);
  };
  const box = { className: 'cfield cnum', inputMode: 'decimal', autoComplete: 'off', maxLength: 10, 'data-enter-skip': true } as const;
  return (
    <section className="crategen" aria-label="Rate Generation">
      <span className="ccap">Rate Generation</span>
      <button type="button" className="crategen-x" title="Close (Esc)" onClick={onClose}>X</button>
      <div className="crategen-grid">
        <span>Old Rate</span><b className="col-span-3">{oldRate === '' ? '' : rateText(oldRate)}</b>
        <span>Size</span><b>{trimZeros(stud.diameter_mm ?? '')}</b>
        <label htmlFor="c-rate-mm">Rate</label><input id="c-rate-mm" data-box="rateSize" {...box} value={rate} onChange={(event) => setRate(event.target.value)} onKeyDown={enterTo('[data-box="rateDisc"]')} />
        <span>Length</span><b>{trimZeros(stud.length_mm ?? '')}</b>
        <label htmlFor="c-rate-disc">Disc</label><input id="c-rate-disc" data-box="rateDisc" {...box} value={disc} onChange={(event) => setDisc(event.target.value)} onKeyDown={enterTo('.crategen-modify')} />
        <span>New Rate</span><b className="col-span-2">{newRate === null ? '' : formatPaise(newRate)}</b>
        <button type="button" className="crategen-modify" data-alt="m" onClick={() => onModify(newRate)}><span><u>M</u>odify</span></button>
      </div>
    </section>
  );
}
