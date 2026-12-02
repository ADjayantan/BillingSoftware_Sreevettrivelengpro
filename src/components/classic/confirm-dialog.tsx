'use client';

import { useEffect, useRef } from 'react';

/** Durga's question box: Yes and No. Enter or Y is Yes; Esc or N is No. Shown while `text` is not null. */
export function ConfirmDialog({ text, onYes, onNo }: { text: string | null; onYes: () => void; onNo: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (text !== null && !dialog.open) dialog.showModal();
    if (text === null && dialog.open) dialog.close();
  }, [text]);
  return (
    <dialog
      ref={box} className="cdialog" aria-label="Question"
      onCancel={(event) => {
        event.preventDefault();
        onNo();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'y' || event.key === 'Y') onYes();
        else if (event.key === 'n' || event.key === 'N') onNo();
      }}
    >
      <p>{text}</p>
      <div className="cdialog-btns">
        <button type="button" className="cdialog-btn" autoFocus onClick={onYes}><span><u>Y</u>es</span></button>
        <button type="button" className="cdialog-btn" onClick={onNo}><span><u>N</u>o</span></button>
      </div>
    </dialog>
  );
}
