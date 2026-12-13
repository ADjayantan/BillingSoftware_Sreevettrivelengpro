'use client';

import { useEffect, useRef, useState } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { api } from '@/lib/api-client';
import { billPreview, itemDetailsProblem } from '@/lib/item-form';
import { setStud, type ProductForm } from '@/lib/product-form';
import { dimension, makeStudCode, normalGrade, type MetalOptions } from '@/lib/stud-code';

/** Keep free typing available beside the saved values, even on the first use. */
function Choice({ label, value, values, limit, hint, numeric, onChange }: {
  label: string;
  value: string;
  values: readonly { value: string; text: string }[];
  limit: number;
  hint: string;
  numeric: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="stud-choice">
      <span>{label}</span>
      <div>
        <input className="cfield" aria-label={label} autoComplete="off" maxLength={limit} placeholder={hint}
          inputMode={numeric ? 'decimal' : 'text'} value={value} onChange={(event) => onChange(event.target.value.trimStart())} />
        <select aria-label={'Saved ' + label} title={'Saved ' + label} className="cfield" value="" data-enter-skip
          onChange={(event) => {
            if (event.target.value) onChange(event.target.value);
          }}>
          <option value="" disabled>{values.length ? 'Choose saved value' : 'Type a new value'}</option>
          {values.map((row) => <option key={row.value} value={row.value}>{row.text}</option>)}
        </select>
      </div>
    </div>
  );
}

const choices = (items: string[]) => items.map((value) => ({ value, text: value }));
const dimensions = (sizes: [string, string][], index: 0 | 1) =>
  choices([...new Set(sizes.map((size) => size[index]))].sort((a, b) => Number(a) - Number(b)));

/** A preview consumes no numbers. Escape leaves the existing item untouched. */
export function StudCode({ item, onApply, onCancel }: {
  item: ProductForm;
  onApply: (next: ProductForm) => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(() => setStud(item, true));
  const [options, setOptions] = useState<MetalOptions | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const box = dialog.current;
    box?.showModal();
    let closed = false;
    void api<MetalOptions>('/api/stud-items/codes').then((reply) => {
      if (closed) return;
      if (reply.ok) setOptions(reply.data);
      else setError('Could not load metal codes. Close and try again.');
    });
    return () => { closed = true; box?.close(); };
  }, []);

  const grade = normalGrade(draft.grade);
  const code = options && makeStudCode(options, grade, draft.length, draft.diameter);
  const next = { ...draft, grade, code: code ?? '', length: dimension(draft.length), diameter: dimension(draft.diameter) };
  const problem = itemDetailsProblem(draft);
  const sizes = options?.sizes ?? [];
  const fields = [
    ['length', 'Length (mm)', 8, '150', dimensions(sizes, 0)],
    ['diameter', 'Diameter (mm)', 7, '12', dimensions(sizes, 1)],
    ['name', 'Product name', 120, 'Stud', choices(options?.names ?? [])],
    ['thread', 'Thread', 80, 'Both ends', choices(options?.threads ?? [])],
    ['hsn', 'HSN code', 8, 'HSN', choices(options?.hsn ?? [])],
    ['gst', 'GST %', 6, 'GST %', choices(options?.gst ?? [])],
    ['ratePiece', 'Rate / piece', 14, 'Optional', choices(options?.piece ?? [])],
    ['rateKg', 'Rate / kg', 14, 'Optional', choices(options?.kg ?? [])],
  ] as const;
  return (
    <dialog ref={dialog} aria-labelledby="stud-code-title" className="cdialog stud-code" onCancel={onCancel}>
      <form onKeyDown={enterAdvances} onSubmit={(event) => {
        event.preventDefault();
        if (code && !problem) onApply(next);
      }}>
        <h2 id="stud-code-title">Build a stud code</h2>
        <div className="stud-code-fields">
          <Choice label="Metal / grade" value={draft.grade} limit={30} hint="Choose or type a metal" numeric={false}
            values={(options?.metals ?? []).map(({ letter, grade }) => ({ value: grade, text: letter ? letter + ' · ' + grade : grade }))}
            onChange={(value) => setDraft({ ...draft, grade: value.toUpperCase() })} />
          <label>Saved length × diameter
            <select className="cfield" value={sizes.find(([l, d]) => l === next.length && d === next.diameter)?.join('X') ?? ''}
              onChange={(event) => {
                const [length = '', diameter = ''] = event.target.value.split('X');
                setDraft({ ...draft, length, diameter });
              }}>
              <option value="">Enter sizes below</option>
              {sizes.map(([l, d]) => <option key={l + 'X' + d} value={l + 'X' + d}>{l} × {d} mm</option>)}
            </select>
          </label>
          {fields.map(([key, label, limit, hint, values]) => (
            <Choice key={key} label={label} value={draft[key]} limit={limit} hint={hint} values={values}
              numeric={key !== 'name' && key !== 'thread'}
              onChange={(value) => setDraft({ ...draft, [key]: value, ...(key === 'hsn' ? { hsnOffered: false } : {}) })} />
          ))}
        </div>
        <div className="stud-code-preview" aria-live="polite">
          <strong>{code ?? (options ? 'Example A|150X12|001' : error || 'Loading metals…')}</strong>
          <span>{!code ? 'Choose a metal and enter both dimensions.' : problem?.say ?? billPreview(next)}</span>
          {item.code && code && code !== item.code && <span>This will replace {item.code} on the form.</span>}
          <small>Metal letters and numbers are assigned when you save the item.</small>
        </div>
        <div className="cdialog-btns">
          <button className="cdialog-btn" type="button" onClick={onCancel}>Cancel</button>
          <button className="cdialog-btn" type="submit" disabled={!code || !!problem}>Use code</button>
        </div>
      </form>
    </dialog>
  );
}
