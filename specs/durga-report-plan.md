# Step 8 of the Durga look: Durga's Reports, build plan

Status: **decided by Claude on the owner's word, 7 Dec 2026**. After "Reports next" the owner said: "You decide, all recommended this app i want to working and structure look like the durga app". So every choice below is Claude's, made to work and to stand where Durga's stands, and is told to the owner with the pictures, to be corrected. Design: `specs/durga-look.md` (order of work, item 6). Durga's screens: the master prompt's report section and the `rpt_*-redraw.png` pictures (Sales Register, Sales Report, DC Register, Payment Register, Payment Reg - Invoice Wise, Payment Pending, Party Master, Item Master).

**Goal:** Durga's report menus and eight of Durga's report screens on a Classic PC, each drawing its report as A4 pages that show on the screen, print, and (Payment Pending) save as a PDF.

**Architecture:** The server reads what a report needs (RLS cookie client, `readAllRows`, Zod) and turns it into a *report document*: words and figures already written as text, every sum made by `billing-math.ts`. The browser draws that document with the bill's own pen (`sheet.ts`, `text-width.ts`) into pages (`Sheets`), for Screen and for Print; the server draws the same pages into a PDF (`sheetsToPdf`). One lazy Classic screen serves all eight pages under `/reports/<name>`; anywhere else they show a note. No migration.

**Tech stack:** Next.js 16 route handlers and client components, Supabase (RLS), Zod, Vitest with PGlite (`tests/db`), the practice copy in Edge (`cdp.mjs`, `Page.printToPDF`).

## The owner's answers

1. "Reports next" (7 Dec 2026), after step 7 went live.
2. "You decide, all recommended this app i want to working and structure look like the durga app": the reports must work on StudFlow's real records, and the menus and screens stand as Durga's do.

## Design decided here (Claude's calls)

### What is built, what waits

Built, the eight reports StudFlow keeps the records for: **Sales Register, Sales Report, Payment Register, Payment Pending, Payment Reg - Invoice Wise, DC Register, Party Master, Item Master**.

Waiting, and not in the menu: Sales Invoice Pending and Customer Order (orders are not tied to bills), the Purchase reports (purchases stay in Expenses & Suppliers, the owner on 1 Dec), Production / Stock Ledger (no stock is kept), Pin Code (no pin codes), Durga's Rate Master report (Durga has no screen for it). Durga's **Invoice Print** range screen waits too: printing many bills in one job needs the PC app to allow it (a new exe). Until then "Invoice Print" opens the bill list, where each bill prints on A4 or A5 with its challan. Durga's DC Print is left out for the same reason (a challan prints from its bill).

### The menus (Durga's structure)

```
Master (M) | Master - Report (R) | Transaction (T) | Transaction - Reports (R) | Utilities (U) | Exit (X) | Backup (B)

Master - Report:          Item Master (I)  /reports/item-master
                          Party Master (P) /reports/party-master
Transaction - Reports:    Sales (S) ▸            Invoice Print (P)          /invoices
                                                 Sales Register (R)         /reports/sales-register
                                                 Sales Report (S)           /reports/sales-report
                          Payment (P) ▸          Payment Register (R)       /reports/payment-register
                                                 Payment Pending (P)        /reports/payment-pending
                                                 Payment Reg - Invoice (I)  /reports/payment-invoice
                          Delivery Challan (D) ▸ DC Register (R)            /reports/dc-register
                          GSTR-1 (G)             /gstr1
                          Excel Books (E)        /books
```

- A submenu is a `<details>` inside its menu's list (one open at a time, `name="classic-sub"`), drawn by the server: it opens with a click and no script.
- Keys, as Windows menus: **Alt+R** opens Master - Report; Alt+R again, while it is open, moves to Transaction - Reports (two menus of one letter, as in Durga). In an open list ↑/↓ move, a letter picks an item or opens its submenu, → on a submenu's name opens it, ← inside a submenu closes it (elsewhere ←/→ go to the next menu), Esc closes the innermost list.
- Durga gives "Payment Reg - Invoice" and "Delivery Challan" no letter; they get **I** and **D** (a bare letter in an open list, so the browser's own Alt+D is untouched).

### The screen (one for all eight, Durga's variants)

Every screen is a band of boxes and buttons over Durga's "Crystal Reports" area: a thin grey toolbar strip (here: "Page 1 of 3", and "No Records Found" when there is nothing) and the pages drawn white on grey, scrolling. Durga's screens differ, and each keeps its own:

| Report | Band | Title on the band | Boxes | Labels | Buttons |
|---|---|---|---|---|---|
| Sales Register | lavender | SALES REGISTER REPORT (BILL STATEMENT) | Report For, From Details, To Details | dark red | Screen, Print |
| Sales Report | lavender | SALES REPORT | the same | dark red | Screen, Print |
| DC Register | lavender | DC REGISTER REPORT | the same | dark red | Screen, Print |
| Payment Register | lavender | none | Report For, From, To | dark red | Screen, Print, Exit |
| Payment Reg - Invoice Wise | lavender | PAYMENT REGISTER INVOICE WISE REPORT | Report For, Selection Mode, Party Name (red labels), Date From, Date To | red boxes, dark red | Screen, Print, Exit |
| Payment Pending | lavender | none | Mode (red label), Date, the party grid (Code, Party Name, ticks, All) | | Screen, PDF, Print, Exit |
| Party Master | plain grey | PARTY MASTER REPORT | Report For, From Details, To Details | black | plain grey Screen, Print |
| Item Master | plain grey | none | Report For, From, To | black | Screen, Print |

Colours as Durga's: band `#C0C0FF`, title blue capitals in the title face of `.cnet b`, labels `#800000` in Times; Screen `#FFC0FF`, Print `#80FF80`, PDF `#FFFF80`, Exit red with white letters; underlined Alt letters S, P, D, X. The party grid is Durga's blue (`#8080FF`) with a white head.

**Report For** (Durga's words; PURCHASE, ORDER MODE and LOCATION left out, StudFlow has none):

| Report | Report For | From / To |
|---|---|---|
| Sales Register | INVOICE NO, INVOICE DATE, PARTY CODE, PARTY NAME | INVOICE DATE: dates; the rest: drop-downs |
| Sales Report | INV NO, INV DATE, ITEM CODE, ITEM DESCRIPTION, PARTY CODE, PARTY NAME | INV DATE: dates; the rest: drop-downs |
| Payment Register | PAYMENT NO, PAYMENT DATE, PARTY CODE, PARTY NAME, SALES, LABOUR, ADVANCE, PAY REF | PAYMENT NO and the parties: drop-downs; the rest: dates |
| DC Register | DC NO, DC DATE, PARTY CODE, PARTY NAME | DC DATE: dates; the rest: drop-downs |
| Party Master | PARTY CODE, DESCRIPTION, MOBILE NO, GST NO | PARTY CODE, DESCRIPTION: drop-downs; MOBILE NO, GST NO: none (every party that has one, in its order) |
| Item Master | ITEM CODE, DESCRIPTION | drop-downs |

- **Durga's drop-downs**, in their order: the numbers of the year on the status bar (bills, challans, receipts: their FY, by number), every party by code or by name, every product by code or by description. A range runs from the From entry to the To entry of that list, both kept. With a drop-down the period is **the whole financial year on the status bar**; with dates it is the dates.
- **Starting values** (Durga starts empty; Claude starts ready): the date choice of each report, From the 1st of this month, To today (IST). A drop-down choice starts at the first and last entry.
- **Durga's sentences** (`REPORT_SAY`): "Enter From or To Details" (a box empty), "From Details is after To Details", "Enter Party Name" (Selection Mode SELECTION without a party), "Select Parties" (Payment Pending, none ticked), "No Records Found" (on the page and the strip), and StudFlow's own for too much: "Too many entries for one report: choose a shorter From and To" (over 4000 rows).
- **Screen** (Alt+S) reads and draws. **Print** (Alt+P) draws first if the boxes changed, then `window.print()`: in a browser its print window, in the PC app Windows' print box (Electron's `window.print()` is `webContents.print({ silent: false })`). The bill's straight printing stays for bills; no new exe. **PDF** (Alt+D, Payment Pending) downloads the same pages from `GET /api/reports/payment-pending?…&as=pdf` (the PC app saves files from the site). **Exit** (Alt+X) goes Home, as the menu bar's Exit.

### The pages (A4 portrait, the bill's pen)

- Units of the frame (100 wide, 145.6 high). Every page: the company's name (bold), its address, the report's title, the scope ("From 01/12/2026 To 07/12/2026", or "INVOICE NO INV/26-27/0001 To INV/26-27/0042 (2026-27)"), the column heads on the tint band; at the foot "Printed on 07/12/2026" and "Page 1 of 3". Dates dd/MM/yyyy, as Durga. Amounts in Indian grouping without ₹ ("1,18,000.00").
- Rows 1.45 high letters; names, addresses and descriptions wrap to at most 3 lines; figures shrink to their column, never cut. A group's heading never ends a page. A **Total** row (bold, a line over the figures) closes each group; **Grand Total** (bold, lines over and under) closes the report; a line of notes follows.
- **Cancelled bills and deleted receipts are listed and never counted**: their figure cells say CANCELLED / DELETED (red, the word itself is the sign), and the notes say so.

| Report | Columns (units of 100) | Rows, groups, totals |
|---|---|---|
| Sales Register | S.No 4, Invoice No 12.5, Date 8.5, Code 6, Party Name 18, Taxable 10.5, CGST 8.5, SGST 8.5, IGST 8.5, R.Off 5, Net Amount 10 | one row a bill (supply and job work: one series). Taxable = subtotal + packing + delivery. Party name from the bill's own copy, code from the party today. By date or number: no groups; by party: a group a party with its Total. Grand Total of every figure, "Bills: 42 (2 cancelled)". |
| Sales Report | S.No 4, Invoice No 12.5, Date 8.5, Party Name 18, Item 21, Pieces 7.5, Kg 8.5, Rate 8, Amount 12 | one row a line of goods (no charge lines, no cancelled bills). Rate with its unit ("12.50 /pc", "84.00 /kg"). Grouped by item (ITEM CODE / DESCRIPTION), by party (PARTY CODE / NAME), none by bill (INV NO / DATE). Totals of pieces, kg (`sumKg`) and amount. |
| DC Register | S.No 4, DC No 12.5, Date 8.5, Code 6, Party Name 19, Invoice No 12.5, Vehicle 10, Transport 9, Pieces 8, Kg 10.5 | one row a challan; pieces and kg from its bill's goods lines; a cancelled bill's challan is CANCELLED. Grouped by party for the party choices. |
| Payment Register (PAYMENT NO / DATE, PARTY CODE / NAME, PAY REF) | S.No 4, Receipt No 12.5, Date 8.5, Code 6, Party Name 19, Mode 8, Ref No 11, Adjusted 10, Advance 9, Amount 12 | one row a receipt (REC). Adjusted = its live uses (bills and opening balance), Advance = amount − adjusted. PAY REF: only receipts with a reference, by reference. Party choices grouped by party. |
| Payment Register (SALES / LABOUR) | S.No 4, Receipt No 12.5, Date 8.5, Code 6, Party Name 22, Bill No 12.5, Bill Date 8.5, Mode 10, Amount 16 | one row a live use of a receipt on a supply / job-work bill, dated in the dates (`payments.received_on`); Mode "Advance" when it came from an advance. |
| Payment Register (ADVANCE) | S.No 4, Receipt No 12.5, Date 8.5, Code 6, Party Name 21, Mode 8, Amount 13, Adjusted 13, Advance 14 | receipts of the dates with something left. |
| Payment Pending | S.No 4, Invoice No 14, Date 9, Due Date 9, Days 7, Bill Amount 19, Received 19, Balance 19 | a group a ticked party that owes: its bills of the Mode dated up to the Date with a balance as they stand today, oldest first; in SALES the opening balance still owed first ("Opening Balance"); Days from the bill's date to the Date; the party's Total; then, if it has one, a note line "Advance with us, not on any bill: 5,000.00". Grand Total, then "Advances not on any bill: …". The scope says "SALES, bills up to 07/12/2026, Selected Parties : All". |
| Payment Reg - Invoice Wise | S.No 4, Invoice No 12.5, Date 8.5, Bill Amount 12, Receipt No 12.5, Rec. Date 8.5, Mode 8, Ref No 10.5, Received 11.5, Balance 11.5 | a group a party; a bill of the Report For type dated in the dates, then its live payments one a row (the bill's cells on its first row), its Balance on its last; a bill with none: one row. Totals per party and Grand Total. |
| Party Master | S.No 4, Code 6.5, Party Name 22, Address 31, Mobile 11, GST No 16, Opening 9.5 | every party of the range; DE-ACTIVE after the name of an inactive one. "Parties: 58" and the Grand Total of opening balances. |
| Item Master | S.No 4, Item Code 12, Description 34, HSN 9, GST % 6.5, Unit Wt (kg) 10, Rate / Piece 12, Rate / Kg 12.5 | every product of the range, description in capitals, DE-ACTIVE marked. "Items: 120". |

## Global constraints

- `/billing` first load stays ≤ 170 KB (169.36 KB, 658 bytes left), measured with `first-loads.mjs` on the practice build. The menu bar's keys are on every page: the submenu keys must fit. Report code is loaded only by the report screens: they use only exports of shared files (`india.ts`, `money.ts`) that browser code already uses, never `billing-math.ts`; everything else they need is in new report files.
- Every sum, total and difference of money or weight is made by `billing-math.ts` (`sumPaise`, `sumKg`, `outstandingPaise`), on the server. The browser only draws. Never edit `tests/billing-math.test.ts` or migrations 001 to 014.
- Every route input through Zod (`query`, params); rows read through `parseRow`; client files import only types from `src/lib/schemas`. Errors reach the screen only through `OWN_SENTENCES`.
- Reads use the cookie-session client (RLS: staff only), `readAllRows` for anything that can pass 1000 rows; business dates in IST; a year is April to March.
- Exactly one `@page` rule per print job, margin 0: the report screen adds `@page { size: A4 portrait; margin: 0; }` while it is open; `print.css` is not touched.
- Classic speaks Durga's words (spelling corrected); StudFlow's own are easy English. The report files that speak join `tests/frame.test.ts`'s list.
- Practice names only; no real GSTIN, address or phone in code or tests. Commit, push and deploy each need the owner's own yes.

## Review focus

- **Printing from inside the frame**: the menu bar, the status bar or the page's margins must not print, and no blank page may come between sheets. Task 6's CSS makes every ancestor of the pages plain in print; task 7's walk prints to PDF and checks that the PDF's pages are the report's pages and hold none of the frame's words.
- **Report For changed after a drop-down was set**: the old ids must not reach the new choice. Task 2 pins `chooseFor` (From and To start again) and `formProblem` (ids not in the list).
- **Two parties of one name, or names differing only in capitals**: a name range must still take exactly the parties between From and To. Task 4 pins `pickRange` by id over the server's one order.
- **Nothing to show** (a new year, a range with no bills): one page with its head and "No Records Found"; Print and PDF still work. Task 3 draws it; task 7 prints it.
- **Payment Pending disagreeing with Payment Entry**: opening balance, advances and deleted receipts must agree with `customer_balances`. Task 5's database test compares them for every party.

---

## Tasks

### Task 1: Durga's report menus

**Files:**
- Modify: `src/components/frame/classic-menu.ts`, `src/components/frame/classic-bar.tsx`, `src/components/frame/classic-keys.tsx`, `src/app/globals.css` (`.cm-sub`), `tests/classic.test.ts`

**Produces:**
- `ClassicItem { label; key; href }`, `ClassicSub { label; key; items: readonly ClassicItem[] }`, `ClassicMenu { label; key; items?: readonly (ClassicItem | ClassicSub)[]; href? }`; `CLASSIC_MENU` as drawn above; `menuLinks(menu): ClassicItem[]` (every link of a menu, submenus flattened).
- The bar: `<details name="classic-sub" class="cm-sub" data-key>` with `<summary class="cm-item">` and its own `.cm-list` to the right (▸ after the name).

- [ ] **Step 1: Failing tests** in `tests/classic.test.ts`: the order `M, R (Master - Report), T, R (Transaction - Reports), U, X, B`; Master - Report's items; Transaction - Reports' entries `[Sales S ▸ (Invoice Print P, Sales Register R, Sales Report S)], [Payment P ▸ (Payment Register R, Payment Pending P, Payment Reg - Invoice I)], [Delivery Challan D ▸ (DC Register R)], GSTR-1 G, Excel Books E`; letters unique in every list but the top's two R's (that pair exactly); every link leads to a page (flattened); the new look's pages are all still reached (`/invoices` by Invoice Print); the HTML has three `<details name="classic-sub"` and `<span>Payment Reg - <u>I</u>nvoice</span>`.
- [ ] **Step 2:** `npx vitest run tests/classic.test.ts` → fails on the order.
- [ ] **Step 3:** The menu, the bar, and `.cm-sub` CSS (the submenu's list at `left: 100%; top: -4px`, the summary drawn as an item with ▸).
- [ ] **Step 4:** `ClassicKeys`: the list in hand is `active.closest('.cm-list')?.parentElement` (else the top menu); its entries are `:scope > .cm-list > .cm-item` and `:scope > .cm-list > details > summary`; →/←/Esc/letters as decided; Alt+letter takes the next top entry of that letter after an open one. Opening a top menu closes every other `<details>` of the bar, submenus too. Keep it short: every byte is on `/billing`.
- [ ] **Step 5:** `npx vitest run tests/classic.test.ts` → passes; `npm run typecheck`.

### Task 2: The words and the form, pure

**Files:**
- Create: `src/lib/report-words.ts`, `src/lib/report-form.ts`, `tests/report-form.test.ts`
- Modify: `tests/frame.test.ts` (the list)

**Produces:**
- `REPORT_NAMES` (the eight, as in the routes), `type ReportName`; `type ListName = 'bills' | 'challans' | 'receipts' | 'parties-code' | 'parties-name' | 'items-code' | 'items-name'`; `ReportFor { key; label; details: 'date' | 'list' | 'none'; list? }`; `REPORTS: Record<ReportName, { menu; title; band: string | null; look: 'strip' | 'plain'; labels: 'details' | 'short'; ink: 'maroon' | 'black'; buttons: 'colour' | 'plain'; kind: 'range' | 'pending' | 'invoice'; reportFor: readonly ReportFor[]; pdf; exit }>`; `REPORT_SAY`.
- `Choice { id; code; name }`; `RangeForm { kind: 'range'; for; from; to }`, `PendingForm { kind: 'pending'; mode: 'sales' | 'labour'; on; parties: 'all' | readonly string[] }`, `InvoiceForm { kind: 'invoice'; for: 'sales' | 'labour'; selection: 'all' | 'selection'; party; from; to }`, `ReportForm`.
- `startForm(name, today): ReportForm`, `chooseFor(name, form, key, today): RangeForm`, `withChoices(form, choices): RangeForm`, `formProblem(name, form, choices?): string | null`, `reportPath(name, form, as?: 'pdf'): string`, `listOf(name, key): ListName | null`.

- [ ] **Step 1: Failing tests**: Sales Register starts on INVOICE DATE from the 1st of the month to today (and on 1 Dec, From = To); `chooseFor` to PARTY NAME empties From/To and `withChoices` fills the first and last; back to INVOICE DATE gives dates again; `formProblem`: an empty box → "Enter From or To Details", a date From after To and a list From after To → "From Details is after To Details", an id not in the choices → "Enter From or To Details", SELECTION without a party → "Enter Party Name", no party ticked → "Select Parties"; MOBILE NO needs nothing; `reportPath` writes `/api/reports/sales-register?for=INVOICE+DATE&from=2026-12-01&to=2026-12-07`, Payment Pending's `parties=all` or a comma list, `&as=pdf`; every `REPORTS` entry's `reportFor` keys are unique and Durga's (PURCHASE, ORDER MODE, LOCATION absent).
- [ ] **Step 2:** `npx vitest run tests/report-form.test.ts` → fails (no module).
- [ ] **Step 3:** Write both files; `report-words.ts` joins `tests/frame.test.ts`'s list.
- [ ] **Step 4:** The test passes; `npx vitest run tests/frame.test.ts` passes.

### Task 3: The pages, pure

**Files:**
- Create: `src/lib/report-doc.ts`, `src/lib/report-sheets.ts`, `tests/report-sheets.test.ts`

**Produces:**
- `ReportColumn { head; width; align: 'left' | 'right'; wrap?: boolean }`; `ReportRow { cells: readonly string[]; tone?: 'group' | 'total' | 'grand' | 'gone' | 'note' }` (`group` and `note`: the first cell spans the row; `gone`: the mark word stands in the figure cells, red); `ReportDoc { title; company: { name; address: string | null }; scope; printed; columns; rows; notes }`; `durgaDate(iso): string` (dd/MM/yyyy).
- `reportSheets(doc: ReportDoc): Sheet[]`: keys `report-1…`, labels "Sales Register report, page 1 of 3".

- [ ] **Step 1: Failing tests**, with the bill test's checks (no mark off the paper, no text over another, none through a line) on HARD documents: 130 rows (three pages, heads on each, "Page 2 of 3"); a 14-lakh row and a 3-crore Grand Total; a party name of 120 letters (wrapped, every word on the page); a group heading that would end a page (moved on); an empty document (one page, "No Records Found"); a `gone` row ("CANCELLED" in red, its figures absent); notes after the Grand Total. Every cell's text appears exactly once across the pages; columns of every `REPORTS` layout add up to at most 100.
- [ ] **Step 2:** `npx vitest run tests/report-sheets.test.ts` → fails.
- [ ] **Step 3:** Write the two files (head and foot on every page; rows from the top of the body down; `wrap()` for wrapping columns, at most 3 lines, the third shrinking to fit).
- [ ] **Step 4:** The test passes.

### Task 4: The eight reports, pure

**Files:**
- Create: `src/lib/report-sales.ts` (Sales Register, Sales Report, DC Register), `src/lib/report-money.ts` (Payment Register, Payment Pending, Payment Reg - Invoice Wise), `src/lib/report-masters.ts` (Party Master, Item Master), `tests/report-doc.test.ts`
- Modify: `tests/frame.test.ts` (the three files speak)

**Produces:** for each report a function from parsed rows to a `ReportDoc`: `salesRegister`, `salesReport`, `dcRegister`, `paymentRegister`, `paymentPending`, `paymentInvoiceWise`, `partyMaster`, `itemMaster`, each taking `{ company, scope, printed, for, … rows }` (the row types of task 5's schemas); `pickRange<T>(sorted, fromId, toId, idOf): T[] | null`; `byText(a, b)` (case- and accent-blind, numbers in number order).

- [ ] **Step 1: Failing tests** with made-up rows: the Sales Register's Grand Total equals the sum of its live bills and leaves out a cancelled one (listed, "CANCELLED"); by PARTY NAME it groups with a Total per party; Taxable = subtotal + packing + delivery; the Sales Report leaves out charge lines and cancelled bills, adds kg to three decimals, groups by item; the DC Register takes pieces and kg from its bill's goods lines; the Payment Register's Adjusted and Advance add up to the amount, a deleted receipt is listed and not counted, SALES lists only supply-bill uses; Payment Pending: opening balance first, bills oldest first, Days to the Date, a party that owes nothing left out, the advance note, the Grand Total; Invoice Wise: a bill with two payments on two rows, its balance on the last; Party Master and Item Master in their order with DE-ACTIVE; `pickRange` over two parties of one name and over a missing id (null).
- [ ] **Step 2:** `npx vitest run tests/report-doc.test.ts` → fails.
- [ ] **Step 3:** Write the three files; sums only with `sumPaise`, `sumKg`, `outstandingPaise`, `decimalToPaise` / `formatPaise`.
- [ ] **Step 4:** The test passes.

### Task 5: Reading, and the two routes

**Files:**
- Create: `src/lib/schemas/reports.ts`, `src/lib/report-data.ts`, `src/lib/reports.ts`, `src/app/api/reports/[name]/route.ts`, `src/app/api/reports/choices/route.ts`, `tests/db/reports.test.ts`
- Modify: `src/lib/india.ts` (`financialYearBounds(isoDate): { from; to }`, server use), `src/lib/api/http.ts` (`OWN_SENTENCES`: the too-many sentence)

**Produces:**
- `reportName`, `REPORT_QUERY: Record<ReportName, ZodType>` (range: `for` of that report, `from`, `to` as dates or uuids by the choice, From ≤ To; pending: `mode`, `on`, `parties` `all` or up to 500 uuids; invoice: `for`, `selection`, `party` when SELECTION, `from`, `to`; all: `as` `pdf` optional), `choicesQuery { list }`, and the row schemas the reports read.
- `buildReport(db, name, query, today): Promise<ReportDoc>` and `reportChoices(db, list, today): Promise<Choice[]>` (`server-only`).
- `GET /api/reports/<name>?…` → `{ doc }`, or with `as=pdf` the PDF (`application/pdf`, `attachment; filename="Payment Pending 07-12-2026.pdf"`); over 4000 rows → 422 `TOO_MANY`. `GET /api/reports/choices?list=…` → `{ choices }`.

- [ ] **Step 1: Failing tests** in `tests/db/reports.test.ts` (the harness, `pgliteFetch`, the route handlers called as in `tests/api/party-rates.test.ts`): bills synced through `sync_invoice` (one cancelled), receipts through `record_receipt` (one voided, one leaving an advance), a challan; then each report's figures from the route equal the database's (`invoices` sums, `receipts`); Payment Pending for SALES and LABOUR with today's Date: for every party, opening due + bills due (both modes) − advance = `customer_balances.balance`; the choices of the year in number order and of parties by name; a signed-in outsider gets nothing; a bad `for`, a From after To, an unknown id → 400; `as=pdf` starts with `%PDF`.
- [ ] **Step 2:** `npm run db:verify` → the new file fails.
- [ ] **Step 3:** Write the schemas, the readers (`readAllRows` by id; `payment_status <> 'paid'` for what is owed), the builder and the routes.
- [ ] **Step 4:** `npm run db:verify` → passes (but the two known grant tests of `tests/db/products.test.ts`).

### Task 6: The screen and its pages

**Files:**
- Create: `src/app/(app)/reports/view.tsx` (`ReportView`), `src/app/(app)/reports/classic-report.tsx` (lazy), `src/app/(app)/reports/report-pages.tsx`, and `src/app/(app)/reports/<name>/page.tsx` for the eight
- Modify: `src/app/globals.css` (`.crpt*` screen styles; `@media print` rules that show only the pages)

**Produces:** `/reports/<name>`: the note in the new look or on a phone ("<Report> is on the PC, in the Classic look."); on a Classic PC Durga's screen as decided, drawing with `Sheets` and `reportSheets`, printing with its own `@page` rule, Alt+S/P/D/X on `data-alt` buttons so the menu bar leaves them alone.

- [ ] **Step 1:** The walk's first part (task 7's script, written now): Alt+R twice, the submenus by keys, each of the eight opens; it fails (no pages).
- [ ] **Step 2:** Write the view, the screen and the pages; the print rules: in print, every element that neither holds nor is inside the pages is hidden, every ancestor of the pages loses margin, padding, border, min-height and background, and each sheet is 210 × 296 mm with a page break before the next.
- [ ] **Step 3:** The practice build; the walk's first part passes; `npm run typecheck`, `npm run lint`.

### Task 7: The walk, the budget, the pictures, the record

**Files:**
- Create: `handoff/practice-copy/classic-report-check.mjs`
- Modify: `handoff/practice-copy/first-loads.mjs` (`/reports/sales-register`, `/reports/payment-pending`), `handoff/practice-copy/README.md`, `specs/durga-look.md`, `specs/durga-rate-plan.md` (its Progress still says not pushed or deployed), this plan's Progress, `CLAUDE.md` (a Reports paragraph)

- [ ] The walk: every report by the keyboard alone; Screen draws pages whose figures equal the practice database's (`/local/sql`); a range by party name; a date range with nothing ("No Records Found"); Durga's sentences; Print to PDF (`Page.printToPDF`, `preferCSSPageSize`): as many PDF pages as sheets, none with the menu bar's words; the PDF button saves a file starting `%PDF`; every box whole and nothing over another from 1024 to 1536 px; a phone and the new look show the note; Exit goes Home.
- [ ] `npm test`, `npm run db:verify`, `npm run typecheck`, `npm run lint`; `tests/billing-math.test.ts`'s SHA-256.
- [ ] `first-loads.mjs`: `/billing` ≤ 170 KB with the menu keys; the report pages under 170.
- [ ] Every walk on the last build (walk, outage, classic, invoice, party, DC, pay, item, rate, report).
- [ ] Pictures at 1366 and 1536 px beside Durga's, and a printed page.

## Progress

Built and checked on the practice copy on 7 Dec 2026; with the owner's yes, committed (`e08438c`), pushed and deployed (`dpl_9CR2KFWzmy5TpkXUEtBo9ov1e7zj`) the same day. No migration.

- **Task 1**: the menus as drawn above (`classic-menu.ts`, `classic-bar.tsx`, `classic-keys.tsx`, `.cm-sub`). The eight `/reports/<name>` pages were made here, as notes, so every new link led to a page from the start (`tests/classic.test.ts` follows every link).
- **Task 2**: `report-words.ts` and `report-form.ts` as planned. Payment Pending's ticked parties travel as party codes, not uuids: short addresses, and the codes are what the grid shows. Beside "too many" (`REPORT_SAY.many`) there is StudFlow's own `REPORT_SAY.needsInternet`, "Reports need the internet", for a PC that cannot reach the cloud: a report is made on the server.
- **Task 3**: `report-doc.ts` and `report-sheets.ts`. A cancelled bill or deleted receipt is a row with a `mark` (CANCELLED or DELETED, in red where its figures would be) rather than a `gone` tone: the word travels with the row. A wrapping column keeps a text on one line while it fits in letters 80% as wide (`SQUEEZE`), so most rows stay one line high. Some widths of the table above changed to give names more room (the Sales Register: Invoice No 11.5, Code 5, Party Name 20); the files hold them. The checks of the bill's pages (off the paper, over another text, through a line) moved to `tests/support/sheet-problems.ts`, shared by both tests.
- **Task 4**: `report-sales.ts`, `report-money.ts`, `report-masters.ts`, and their common parts in `report-rows.ts` (`pickRange`, `byText`, `partiesOf`, the headings). The DC Register says how goods went in the challan's own words (`TRANSPORT_MODES`, now exported by `print-documents.ts`). A group's heading has one space, "Annai Tools (A001)": the pen makes every run of spaces one, so a second space would have been in the document and never on the page (the walk's first full run found it).
- **Task 5**: `schemas/reports.ts`, `report-data.ts`, `reports.ts` and the two routes. Reading every row went into `read-all.ts` as `readTable` and `readTableIn` (past 1000 rows, each row through `parseRow`), and `month-data.ts` uses them too. No `financialYearBounds`: the readers take the rows whose own `fiscal_year` is the year on the status bar. No change to `OWN_SENTENCES`: a report's refusals are `ApiError`s carrying Durga's sentences, which reach the screen as they are; `OWN_SENTENCES` stays for the database's words. The test is `tests/api/reports.test.ts` (the route handlers on PGlite, as the other route tests), so it runs in `npm test`, not in `db:verify`.
- **Task 6**: as planned. The drop-downs read "Annai Tools (A001)" by name and "A001 - Annai Tools" by code, so either is found by typing its first letters. In Invoice Wise each date's label and box are one pair (`.crpt-pair`): at 1366 px a label had stayed on the first line while its box went to the next.
- **Task 7**: `classic-report-check.mjs` 174 of 174 (it adds 60 parties, "Zeta Practice Works 01" …, so that the Party Master prints on two pages). `tests/billing-math.test.ts` keeps its SHA-256; typecheck clean; lint 0 errors (3 warnings, in step 3's `tests/db/party-master.test.ts`); `npm test` 1814 of 1816 and `db:verify` 318 of 320, the 2 failing being the known ID-counter grant tests of `tests/db/products.test.ts` (on main since 011). Every walk on the last build: walk 48 and outage 13 (ALL GOOD), classic 33, invoice 114, party 117, DC 124, pay 118, item 135, rate 103, report 174, none failed; `print-check.mjs` 28 print jobs, 0 wrong (the bills print as before). `widths.mjs` finds one thing, older than this step: the bills page's "All months" box 16 px out of its box at every width (this step's CSS reaches only `.crpt*` and the menu bar's `.cm-sub*`). First loads (KB of 170): `/billing` 169.50 (169.36 before: the submenus' keys are on every page, 0.14 KB each; 516 bytes left), a bill 165.52, `/money` 159.27, `/stud-master` 154.65, `/customers` 151.60, `/dispatch` 150.63, `/home` 148.79, `/rate-master` 148.12, `/reports/sales-register` and `/reports/payment-pending` 148.12 (the report screen loads only when opened).

Choices made on the way, told to the owner to be corrected:

- Every report starts ready: the date choice of the screen, From the 1st of the month, To today; a drop-down choice from its first entry to its last (Durga starts empty).
- At 1366 px the Party Name box of Invoice Wise cuts the end of a long name's code ("Kongu Pump Works (K0…"); the open list shows it whole, and at 1536 px it fits.
