'use client';

import { useEffect, useRef } from 'react';

/**
 * Durga's question box: Yes and No. Enter or Y is Yes; Esc or N is No. Shown while `text` is not null.
 * With `field` it also asks for a reason (Delete cancels a bill, which keeps its reason): Yes waits
 * for 3 letters of it, the database's own least, and the letters typed there answer nothing.
 */
export function ConfirmDialog({ text, onYes, onNo, field }: {
  text: string | null;
  onYes: () => void;
  onNo: () => void;
  field?: { label: string; value: string; onChange: (value: string) => void } | undefined;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (text !== null && !dialog.open) dialog.showModal();
    if (text === null && dialog.open) dialog.close();
  }, [text]);
  const ready = !field || field.value.trim().length >= 3;
  return (
    <dialog
      ref={box} className="cdialog" aria-label="Question"
      onCancel={(event) => {
        event.preventDefault();
        onNo();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.target instanceof HTMLInputElement) {
          if (event.key === 'Enter' && ready) {
            event.preventDefault();
            onYes();
          }
          return;
        }
        if ((event.key === 'y' || event.key === 'Y') && ready) onYes();
        else if (event.key === 'n' || event.key === 'N') onNo();
      }}
    >
      <p>{text}</p>
      {field ? (
        <label className="cdialog-field">
          {field.label}
          <input className="cfield" aria-label={field.label} autoFocus maxLength={300} value={field.value} onChange={(event) => field.onChange(event.target.value)} />
        </label>
      ) : null}
      <div className="cdialog-btns">
        <button type="button" className="cdialog-btn" autoFocus={!field} disabled={!ready} onClick={onYes}><span><u>Y</u>es</span></button>
        <button type="button" className="cdialog-btn" onClick={onNo}><span><u>N</u>o</span></button>
      </div>
    </dialog>
  );
}
