'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { desktopBridge, printAnswerText, readPrintAnswer, type DesktopBridge } from '@/lib/desktop';

const unchanging = (): (() => void) => () => undefined;
const onServer = (): null => null;

function consumeAuto(): void {
  const address = new URL(window.location.href);
  address.searchParams.delete('auto');
  window.history.replaceState(window.history.state, '', address);
}

async function printAt(to: DesktopBridge, choose: boolean): Promise<string> {
  try {
    return printAnswerText(readPrintAnswer(await (choose ? to.choosePrinter() : to.print())));
  } catch {
    return printAnswerText({ ok: false, reason: 'failed' });
  }
}

/** In a browser, the browser's print window. In the PC app, straight to the printer kept for this paper. */
export function PrintButton({ auto = false }: { auto?: boolean }) {
  // Read after the page has loaded: the server's page and the first browser render stay the same.
  const bridge = useSyncExternalStore(unchanging, desktopBridge, onServer);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const printed = useRef(false);

  useEffect(() => {
    if (!auto) return;
    let cancelled = false;
    void document.fonts.ready.then(async () => {
      if (cancelled || printed.current) return;
      printed.current = true;
      // Consume the request before printing: reloading the preview cannot duplicate a job.
      consumeAuto();
      // Read at send time, after hydration, so the installed PC app uses its saved printer.
      const to = desktopBridge();
      if (!to) { window.print(); return; }
      setBusy(true);
      setSaid('');
      const answer = await printAt(to, false);
      if (!cancelled) { setSaid(answer); setBusy(false); }
    });
    return () => { cancelled = true; };
  }, [auto]);

  async function send(to: DesktopBridge, choose: boolean): Promise<void> {
    printed.current = true; // a manual request wins if fonts for the automatic request are still loading
    consumeAuto();
    setBusy(true);
    setSaid('');
    setSaid(await printAt(to, choose));
    setBusy(false);
  }

  if (bridge === null) return <button type="button" className="btn btn-primary" autoFocus onClick={() => { printed.current = true; consumeAuto(); window.print(); }}>Print</button>;
  return (
    <>
      <button type="button" className="btn btn-primary" autoFocus disabled={busy} onClick={() => void send(bridge, false)}>Print</button>
      <button type="button" className="btn" disabled={busy} onClick={() => void send(bridge, true)}>Change printer</button>
      <span role="status" className="text-[14px]">{said}</span>
    </>
  );
}
