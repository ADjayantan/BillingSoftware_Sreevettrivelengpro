'use client';

import { useMemo, useState, type UIEvent } from 'react';
import { Sheets } from '@/components/sheets';
import type { ReportDoc } from '@/lib/report-doc';
import { reportSheets } from '@/lib/report-sheets';
import { REPORT_SAY } from '@/lib/report-words';

/**
 * Durga's report window under the boxes: a grey strip (the page in view, or "No Records Found", and
 * Durga's sentence) over the pages, white on grey, drawn as they print. The screen gives each report a
 * window of its own, so a new one starts at its first page.
 */
export function ReportPages({ doc, busy, say }: { doc: ReportDoc | null; busy: boolean; say: string | null }) {
  const sheets = useMemo(() => (doc ? reportSheets(doc) : []), [doc]);
  const [at, setAt] = useState(1);

  /** The page in view: the last whose top has passed a third of the window. */
  const onScroll = (event: UIEvent<HTMLDivElement>): void => {
    const area = event.currentTarget;
    const line = area.getBoundingClientRect().top + area.clientHeight / 3;
    let page = 1;
    area.querySelectorAll('.sheet').forEach((sheet, i) => {
      if (sheet.getBoundingClientRect().top <= line) page = i + 1;
    });
    setAt(page);
  };

  const where = busy ? 'Making the report…' : doc === null ? '' : doc.rows.length === 0 ? REPORT_SAY.none : `Page ${at} of ${sheets.length}`;
  return (
    <section className="crpt-view" aria-label="Report">
      <div className="crpt-strip">
        <span role="status">{where}</span>
        {say && <span className="csay" role="alert">{say}</span>}
      </div>
      <div className="crpt-pages" role="region" aria-label="Pages" tabIndex={0} onScroll={onScroll}>
        {sheets.length > 0 && <Sheets sheets={sheets} paper="a4" />}
      </div>
    </section>
  );
}
