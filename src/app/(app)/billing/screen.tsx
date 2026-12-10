'use client';

import { useEffect, useRef, useState } from 'react';
import * as f from '@/lib/bill-form';
import { istDate } from '@/lib/india';
import { offlineEngine } from '@/lib/offline';
import ClassicInvoice from './classic-invoice';
import { useBillEditor, type Opened } from './use-bill-editor';

/** One id per bill, from the first moment, kept through crashes, retries and edits. */
const mintId = (): string => `OFFLINE-${crypto.randomUUID()}`;
const mintForm = (type: f.BillType = 'supply'): f.BillForm => f.newBill(mintId(), istDate(new Date()), type);

/**
 * Rendered only in the browser, once this PC's store has been read: the page itself is static,
 * so it opens with no cloud and no internet.
 */
export function BillingScreen() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const release = useRef<() => void>(() => undefined);

  useEffect(() => {
    let left = false;
    void (async () => {
      const wanted = new URLSearchParams(window.location.search).get('bill');
      const engine = await offlineEngine();
      const fresh = mintForm();
      let form: f.BillForm | null = null;
      let restoredAt: number | null = null;
      if (engine) {
        const draft = await engine.openDraft(wanted, fresh.tempId).catch(() => null);
        if (left) return draft?.release();
        if (draft) release.current = draft.release;
        form = draft?.record ? f.reviveForm(draft.record.form, fresh.today) : null;
        restoredAt = form ? (draft?.record?.updated_at ?? null) : null;
      }
      if (left) return;
      if (wanted) window.history.replaceState(null, '', '/billing');
      setOpened({ turn: 0, form: form ?? fresh, engine, restoredAt });
    })();
    return () => {
      left = true;
      release.current();
      release.current = () => undefined;
    };
  }, []);

  async function show(form: f.BillForm, words: Pick<Opened, 'error' | 'said'> = {}): Promise<void> {
    release.current();
    release.current = opened?.engine ? await opened.engine.newDraftLock(form.tempId) : () => undefined;
    setOpened((old) => ({ turn: (old?.turn ?? 0) + 1, form, engine: old?.engine ?? null, restoredAt: null, ...words }));
  }

  if (!opened) return <><h1 className="page-title">New bill</h1><p className="text-muted" role="status">Opening…</p></>;
  return (
    <BillSession
      key={opened.turn} opened={opened}
      onNew={(type, said) => void show(mintForm(type), said === undefined ? {} : { said })} onReopen={(form, error) => void show(form, { error })}
    />
  );
}

/**
 * One bill, one editor for its whole life: an editor started again from `opened` would show the
 * bill as it was opened, and its next keystroke would save that over everything typed since.
 * Durga's Sales Invoice and all it uses come through one door (invoice-door.ts), which this PC's
 * offline copy goes through too, so her screen is here when the internet is not.
 */
function BillSession({ opened, onNew, onReopen }: {
  opened: Opened;
  onNew: (type: f.BillType, said?: string) => void;
  onReopen: (form: f.BillForm, error: string) => void;
}) {
  const s = useBillEditor(opened, onNew);
  return <ClassicInvoice s={s} onReopen={onReopen} />;
}
