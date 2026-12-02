# Step 2 of the Durga look: the Classic invoice, build plan

Status: **approved picture and answers, 1 Dec 2026 ("Yes, all recommended"); built and checked the same day (Progress below); committed 2 Dec with the owner's yes; not deployed.** Design: `specs/durga-look.md`. The owner's picture: Durga's layout (peach header, yellow item box with an entry row and a grid, peach tax box, pink button column, party list on the right) with StudFlow's fields and made-up data.

## The owner's answers for this screen

1. The layout as drawn. 2. No discount % for now (it would change GST arithmetic and the database). 3. No Rate Generation box. 4. Packing **and** Freight, as today. 5. Print copies: the three of CGST Rule 48, ORIGINAL FOR RECIPIENT, DUPLICATE FOR TRANSPORTER, TRIPLICATE FOR SUPPLIER. 6. Durga's "Check Last Invoice Date": a bill may not be dated before the last issued bill.

## Global constraints

- **One engine.** Classic and the new look drive the same bill: `bill-form.ts` state, the same draft lock, autosave, queue, `composeBill`, sync, AI fill, margin check, new customer, lots. No money arithmetic outside `billing-math.ts`; no second copy of the editor's logic.
- `/billing` stays static (`dynamic = 'error'`), offline, and within 170 KB first-load JS (168.0 KB before this step). The Classic invoice is a **lazy part**, loaded only when Classic shows; if it cannot load (offline before its first use), the new-look editor opens instead, so billing never stops.
- Durga's words with the spelling corrected (owner, 1 Dec); every word file that speaks goes into `tests/frame.test.ts`'s list.
- Phones and the new look unchanged; `walk.mjs` (42) and `outage.mjs` (13) keep passing.
- Keys: Enter moves on in Durga's Tab order; Alt + the button letters; the Delete key removes the chosen grid row; double-click a row to change it.

## Tasks

1. **Share the logic.** Move `BillEditor`'s state, effects and handlers (screen.tsx, lines 130 to about 500) unchanged into `useBillEditor(opened, onNew, onReopen)` in `src/app/(app)/billing/use-bill-editor.ts`; `BillEditor` draws the new look from it. Proof: unit tests, `walk.mjs`, `outage.mjs` as before.
2. **Entry modes, words and checks (pure, tests first).** `src/lib/entry-mode.ts`: modes `start | new | find | edit`, the buttons each mode opens (prompt section 4.4), Durga's questions and answers ("Are you Sure To Save", "Sales Invoice Saved successfully", "Do You want to Print This Report", …). `lastDateProblem(date, lastIssued)`: "Check Last Invoice Date".
3. **Entry row to grid (pure, tests first).** `src/lib/classic-entry.ts`: the entry row (product, qty, unit, rate, HSN, GST %) becomes a line of the form through `bill-form.ts` (its `filledBy` rules stay the only ones); Update adds or replaces; the Delete key removes; a double-clicked row comes back to the entry row.
4. **Parts of every Classic entry screen.** `ButtonColumn` (Durga's order, `data-alt` letters so they win over the menu bar, focus red), `ConfirmDialog` (Yes and No; Enter = Yes, Esc = No), `PartyList` (from `searchCustomers`, which falls back to the PC's copy; double-click or Enter picks).
5. **The Classic invoice** (`src/app/(app)/billing/classic-invoice.tsx`): header box, item box with entry row and grid, tax box, button column, party list; drawn from `useBillEditor`. New, Save, Cancel, Exit and Print (on the saved bill) work here; Find, Edit and Delete are greyed in New mode, as in Durga's table, until step 2b brings them into this screen; meanwhile an old bill opens from the Sales Register (`invoices/[id]`, with its edit, cancel and print).
6. **Choose the look on `/billing`.** `classicNow` and `onLookChange` (`device-look.ts`: the `<html data-look>` and the width, kept up to date) in a `BillSession` that holds the one editor of the bill; a lazy import of the Classic invoice with the new-look editor as its fallback.
7. **Print copies.** The three GST copy marks on the bill (`print-documents.ts` and `bill-sheets.ts`; `tests/bill-sheets.test.ts` keeps every mark on the paper); A4, A5 and the Drive PDF.
8. **Checks.** Unit tests; `classic-invoice-check.mjs` in Edge (a bill by keyboard in Classic, offline too); `walk.mjs`, `outage.mjs`, `widths.mjs`, `print-check.mjs`; the size of `/billing`; pictures beside Durga's; the owner's OK.

## Progress (1 Dec 2026)

- Task 1 done: `use-bill-editor.ts` holds the logic, moved unchanged (the page element and the focus effect stay with each drawing; `save()` takes an optional event). Unit tests, lint, typecheck; `walk.mjs` all good, `outage.mjs` 13 of 13; `/billing` 168.4 KB.
- Task 2 done: `src/lib/entry-mode.ts` (buttons, modes, Durga's words, `lastDateProblem`), `tests/entry-mode.test.ts`; added to the frame test's speaking files.
- Task 3 done: `src/lib/classic-entry.ts` (`entryKey`, `gridLines`, `entryProblem`, `removeLine`), `tests/classic-entry.test.ts`. The entry row is the line being typed (the form's last blank line, or a double-clicked one), so it is in the draft.
- Task 4 done: `src/components/classic/` (`button-column.tsx`, `confirm-dialog.tsx`, `party-list.tsx`), `tests/classic-parts.test.ts`.
- Task 5 done: `classic-invoice.tsx`. The entry row keeps its line from the first keystroke (`typeEntry`): the form adds a new blank line at once, which must not take over the typing. Alt+U is the entry row's Update (Durga's), so the Utilities menu stays shut. No to "Are you Sure To Save" says "Sales Invoice Not Saved"; a bill with its number says "Sales Invoice Saved successfully" (`SavedBill`'s `savedWords`). Find, Edit and Delete stay greyed, as Durga's table has them in New mode; an old bill is opened from Transaction - Reports, Sales Register, until step 2b.
- Task 6 done, and changed after the first Edge run: **one editor per bill** (`BillSession` in `screen.tsx` holds `useBillEditor`; both looks only draw it). Before, a look change (the switch, or a 1366 window snapped to half the screen) started a new editor from the bill as it was opened, and its next keystroke saved that over everything typed since: the check lost a typed bill that way.
- Room from 1024 px: the party list shows from 85rem (1360 px: a 1366 laptop at 100%, the owner's 1536); entry-row boxes fill their cells (an input is about 20 letters wide unless told, and ran under its neighbour); the header wraps; the tax box's columns share what is left.
- Task 7: already in place since the owner's bill (25 Nov): the three marks of Rule 48 on A4 and A5, **All copies** on the print page (Durga asks for copies when printing; the owner chose these three), the Drive PDF keeps the Original. Held by `tests/print.test.ts` ("copies are labelled as the law wants them"), `tests/bill-sheets.test.ts` (every copy on the paper) and `print-check.mjs` (`copies=all`). Durga's "Do You want to Print This Report" comes with the Print button of Find mode, step 2b.
- Task 8: `handoff/practice-copy/classic-invoice-check.mjs` (Edge, practice copy): **75 of 75**. Its first runs found, and it now holds: the look change that lost a bill (above); entry-row boxes running under each other at every width and the description 18 px wide at 1024; Alt+U opening the Utilities menu; "Clear this bill?" asked in the browser's own box, which stops every key of the page (now Durga's box: the editor's `askWith`); the header wrapping and the grid growing until NET AMOUNT fell under the status bar on a 1366 × 768 laptop (the grid now keeps a screen-fitted height and scrolls to its newest line: 24 px to spare there, 26 at 1536 × 864). Also `cdp.mjs` answers a browser box with No and counts it as an error, so no check waits for ever.
- Unit tests 1388 of 1390 (the 2 are `tests/db/products.test.ts`, migration 011's grants on `quotes_quote_no_seq`, waiting for migration 012 and the owner's yes); typecheck and lint clean; `walk.mjs` and `outage.mjs` all good, `classic-check.mjs` 33 of 33, `print-check.mjs` 28 jobs 0 wrong, `widths.mjs` only the older Bills month list (16 px out at 320 to 768); `/billing` 168.9 KB of 170.
- Left for step 2b: Find, Edit and Delete on this screen; Durga's "Do You want to Print This Report" with the Print button of Find mode. Known: the party list shows at most 12 parties (`SHOWN`); the new-customer, address and lots boxes keep the new look's style inside Classic's boxes.

## Review focus

- A bill typed in Classic and in the new look must give the same draft, payload and total (one engine).
- A PC offline before Classic was ever loaded still bills (fallback).
- Alt letters of the button column win over the menu bar's (Alt+U, Alt+R, Alt+X).
- The last-date check must not refuse a bill that the database would take only because the PC's knowledge of the last bill is stale: it warns from what the PC knows; the database's own rules stay the final word.
