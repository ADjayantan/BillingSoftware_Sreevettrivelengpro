# Step 5 of the Durga look: Payment Entry, build plan

Status: **approved 5 Dec 2026 ("Way 2, all recommended")** after three pictures in the real Classic frame (practice names): a payment of 50,000 that clears the opening balance and three bills and keeps the rest as advance; Advance Post three days later; and, for Way 1, the same money with nowhere to go. Design: `specs/durga-look.md` (Payment Entry). Durga's screen: the master prompt's section 7.8 (`paymententry_auto`).

**Goal:** Durga's Payment Entry on a Classic desktop, and one kind of payment behind every screen: a numbered payment from a party, spread over what the party owes oldest first, the rest kept as advance.

**Architecture:** Migration 013 adds `receipts` (one row per payment that came in, numbered `REC/<FY>/<seq>` by the database) and turns each `payments` row into "money of one receipt put on one bill, or on the party's opening balance". The database posts the money (one transaction, a lock per party); the screens show the same posting first with `spreadMoney` (`billing-math.ts`) and the database refuses a save whose posting differs from the one shown. The Classic screen is a lazy part of `/money`, as the DC screen is of `/dispatch`.

**Tech stack:** Postgres 15 (PGlite in tests), Next.js route handlers with Zod, React client components, Vitest, the practice-copy walks in Edge.

## The owner's answers

1. **Payment No.**: given by the database at Save, 0001 from each financial year by itself (no opening number). The screen shows `0003`; lists and the bill page show `REC/26-27/0003`. Find by number ("3" is this year's 0003) or party, or from the list under the grid.
2. **Old dues**: the Party Master's Opening Balance (one amount per party) is cleared first, then StudFlow bills oldest first, job-work bills too (Type LABOUR). Durga's old-bills screen (Payment Post) is not built (1 Dec).
3. **Advance**: what is left is kept as the party's advance (the purple box), taken off the party's balance, used first by the next payment of that party; **Advance Post** uses it on what is due without new money ("Payment Advance Post Completed"; with none, "No Advance Payment"). GST on a job-work advance: the owner asks the auditor; StudFlow only records.
4. **Delete / Edit**: Delete is the owner's, with a reason: the whole payment goes and its bills owe again, those paid later from its advance too. Edit stays grey: a wrong payment is deleted and entered again.
5. **Mode / Ref**: CASH, UPI, NET BANKING, CHEQUE / DD, TDS, OTHERS. Every mode but cash needs its number ("Enter Payment Reference or Payment Type Details."). The same number twice for the same party is refused: "Payment Reference already Entered in Old Entry. Check Payment Ref." Payment For: SALES only.
6. **Columns**: Type | Inv No | Date | Amount | Recd. Before | Adj. Amt | Adv. Amt | Balance (Durga's Recd AMt and Paid AMt replaced by Recd. Before and Balance).
7. **Print** grey for now; Payment Entry needs the internet; the phone's Money received page saves the same payments.

## Design decided here

### Data (migration `013_payment_entry.sql`)

- `public.receipts`: `id`, `receipt_no` (`REC/26-27/0001`, unique), `fiscal_year` (= `fiscal_year_of(received_on)`), `receipt_seq` (unique per FY), `customer_id` (FK, NO ACTION), `received_on`, `amount` (> 0, < Infinity, 2 decimals), `mode` (`payment_mode`), `reference` (≤ 80), `client_receipt_id` (uuid, unique: a retry cannot post twice), `voided_at` / `void_reason` (a pair, 3–300 characters), `created_by`, `created_at`, `updated_at`. RLS on; staff read; nobody writes but the RPCs; `stamp_row`, `stamp_creator`, `log_change`, `reject_change` (no delete), `receipts_mark_books`.
- `public.payments` gains `receipt_id` (FK, NOT NULL after the backfill) and `from_advance` (boolean, default false); `invoice_id` may be null: money on the party's opening balance. `settles_invoice` only with a bill.
- Every existing payment gets a receipt of its own (numbered in date order per FY). A payment written without a receipt gets one from a BEFORE INSERT trigger: that is how money taken with a bill (`sync_invoice`) is numbered, without touching `sync_invoice`.
- `document_sequences.series` takes `REC`; `private.next_receipt_seq(fy)` starts each FY at 1 by itself.
- Advance is not stored: a receipt's leftover is its amount less its live uses. The party's advance is the sum of its live receipts' leftovers.
- `customers.opening_balance` cannot go below what live payments cleared of it (a trigger; Party Master and new-look form show the database's sentence).

### Posting (one place in SQL, mirrored by `spreadMoney`)

- What is due, in order: the opening balance still owed (if above 0), then open bills (not cancelled, not paid) by `invoice_date`, `fiscal_year`, `invoice_seq`.
- Where the money comes from, in order: the party's older leftovers (oldest receipt first: `received_on`, `fiscal_year`, `receipt_seq`), then the new money. Each due item takes all it can from each source in turn; what the new money does not place is kept.
- `public.record_receipt(payload)`: staff; read committed; `pg_advisory_xact_lock` on the party first (receipts, Advance Post and deletes of one party queue; two parties never wait for each other), then the party's open bills `for update` by id, then the REC counter. Idempotent on `client_receipt_id` (same details: the same answer, `replayed`; other details: 23505). Refuses: no party, a date in the future, a reference used by a live payment of the same party in any mode but cash (23505, Durga's words), and a posting different from `shown` (23514, "The bills of this party changed. Look at them again"). Answer: the receipt, every due item with `amount`, `received_before`, `from_advance`, `adjusted`, `balance`, then `kept` and the party's `advance`.
- `public.advance_post(customer_id)`: staff; the same lock and posting with no new money, dated today (IST); "No Advance Payment" (23514) without a leftover; "Nothing is due" when nothing waits.
- `public.void_receipt(receipt_id, reason)`: owner; voids the receipt and every live use of its money (later Advance Post uses too); recomputes `amount_paid` and `payment_status` of each bill touched.
- `public.record_payment(payload)` keeps its signature for the bill page: a receipt for one bill (amount up to what is due, `settles_invoice` allowed, no advance used). `public.void_payment(payment_id, reason)` keeps its signature: it deletes the payment's whole receipt.
- Reads, as the caller, staff only, amounts as text: `public.party_dues(customer_id)` (opening due, open bills, leftovers, advance), `public.receipts_found(q, month, skip, take)` (now receipts: number, date, party code and name, amount, mode, reference, what it paid, voided), `public.receipt_found(receipt_id)` (a receipt and where its money went), `public.customer_balances(...)` (balance = opening still owed + bills − advance; adds `advance`).
- Books: a receipt marks the month of its date; a use marks its own month, its bill's and its receipt's. The Receipts sheet lists receipts (Received on, Payment No, Customer, Amount, Mode, Reference, Status, Why deleted), so money from an advance is never counted twice.

### Screens

- **Classic** (`/money` on a Classic desktop, Transaction › Payment Entry): Durga's places: the head (Payment No., Entry Date, Advance Post; Party Code / Name; Transaction Amount, Available Advance, Payment For; Payment Mode/Ref), Payment Used Details, the payments list under them, the parties on the right; Durga's button column (Edit and Print grey). Modes: start, new (typing a payment), find (a payment saved or found). The grid shows every due item when a party is picked and the posting as the amount is typed.
- **New look** (`/money`, phones): Who paid → what is owed (opening, bills, advance) → amount → "Where it goes" (the same posting) → how it came, date, number → Save; Advance Post when there is an advance and something is due. "What came in" lists payments. The bill page records money for that bill only (as today, now numbered) and shows each payment's number; Undo (owner) deletes the whole payment and says so; money from an advance shows where it came from and has no Undo.

## Constraints

- Migration 013 is new and append-only: 001–012 stay as they are. `npm run db:verify` before anything is applied; 013 runs on live only with its own yes, **before** the deploy (its own yes). Between the two, the live `/money` list cannot read the new `receipts_found` (0 payments live): deploy right after.
- `billing-math.ts` holds `spreadMoney`; `tests/billing-math.test.ts` stays untouched. A PGlite test proves the SQL posting and `spreadMoney` agree.
- `/billing`'s first load stays ≤ 170 KB (169.4 now): nothing it loads changes. `/money` ≤ 170 KB, the Classic screen lazy.
- Words: the Classic screen speaks Durga's words (spelling corrected), the new look easy English; every file that speaks is in `tests/frame.test.ts`. Server sentences pass `OWN_SENTENCES` (`record_receipt`, `advance_post`, `void_receipt` added).
- Client components import types only from `src/lib/schemas/*` (no Zod in a first load).

## Tasks

1. **Migration 013, tests first** (`tests/db/receipts.test.ts`): numbering per FY and the backfill; spread (opening first, bills oldest first, job-work too, cancelled and paid left out); kept as advance; the next payment uses the advance first; Advance Post and its two refusals; delete of a payment whose advance was used later; duplicate reference (refused for the same party; allowed for another party, for cash, after a delete); a changed posting refused; replay and edited replay; staff cannot delete; money with a bill gets a receipt; the opening-balance guard; `party_dues`, `receipt_found`, `receipts_found`, `customer_balances`; no direct writes. Existing DB tests follow the new shapes (`schema`, `home`, `hardening`, `books`).
2. **`spreadMoney`, tests first** (`tests/receipt-spread.test.ts`, `tests/db/receipt-alignment.test.ts`): `spreadMoney(dues: readonly DueItem[], sources: readonly MoneySource[], newPaise: number): MoneyPlan` with `DueItem { key: string; due_paise: number }`, `MoneySource { key: string; left_paise: number }` (the new money is the last source, key `'new'`), `MoneyPlan { uses: { due: string; source: string; paise: number }[]; kept_paise: number }`.
3. **Schemas, reads and routes, tests first** (`tests/api/routes.test.ts`): `src/lib/schemas/receipts.ts` (`receiptInput` with the reference rule, `receiptAnswer`, `partyDues`, `receiptsFound`, `receiptFound`); `data.ts` `partyDues`, `findReceipts`, `getReceipt`; `POST/GET /api/receipts`, `GET /api/receipts/[id]`, `POST /api/receipts/[id]/void`, `GET /api/customers/[id]/dues`, `POST /api/customers/[id]/advance-post`; `paymentInput` gets the reference rule; `OWN_SENTENCES` grows.
4. **The screen's logic, pure, tests first** (`src/lib/payment-screen.ts`, `tests/payment-screen.test.ts`): `PAY_SAY` (Durga's words and StudFlow's), `PAY_MODES` (Durga's capitals → `payment_mode`), `payNumberOf(text, today)`, `paymentLookup(typed, rows, today)`, `gridRows(dues, plan)`, `payFoot(...)`, `referenceProblem(mode, reference)`.
5. **Classic Payment Entry**: `money/view.tsx` (`MoneyView`: the new look, or the lazy `classic-payment.tsx` where Classic shows), `money/page.tsx` hands it the payments list; the `.cpay` rules in `globals.css`.
6. **New look and bill page**: `take-money.tsx` (party, posting, Advance Post), `money-fields.tsx` (a party's money: no bill limit, no settles), `money/page.tsx`'s list; `invoices/[id]/actions-panel.tsx` (numbers, Undo's question, the reference rule).
7. **Books, backup, balances, words**: `month-data.ts` and `month-workbook.ts` (Receipts sheet), `weekly-backup` (receipts and the new columns), customers pages read the new balance, `CLAUDE.md` (a 013 section), `specs/durga-look.md` (Payment row, open point 2).
8. **Checks**: `npm test`, `npm run db:verify`, typecheck, lint, `next build` first loads; `handoff/practice-copy/classic-pay-check.mjs` (New, party, amount, posting, Save and its number, Find by number and list, Delete with a reason, Advance Post and "No Advance Payment", the reference rules, a phone width shows the new look); `fill.mjs` (opening balances, numbered payments with references) and `walk.mjs` follow; the other walks as before; pictures.

## Review focus

- Two PCs taking money from the same party at the same moment: the second waits for the first and posts on what is left; the same UTR typed on both is refused once.
- A payment dated in the last financial year: its number comes from its own date's year.
- Deleting a payment whose advance was already used by Advance Post on a later bill: that bill owes again, and the party's balance is right.
- The opening balance lowered on the Party Master below what payments already cleared: refused, in words.
- A reply lost after Save: the retry with the same payment gives the same number; an edited retry is refused, nothing posted twice.
- Cancelling a bill paid by a payment over several bills: refused until that payment is deleted (as today: "void them before cancelling").

## Progress

6 Dec 2026: tasks 1 to 8 built and checked on the practice copy; the same day, each with the owner's yes, committed (`8eebdb9`), 013 run on the live database, and deployed live.

- `classic-pay-check.mjs` 118 of 118 in Edge.
- The other walks, on the same last build: `walk.mjs` 48 ALL GOOD, `outage.mjs` 13 ALL GOOD, `classic-check.mjs` 33 of 33, `classic-invoice-check.mjs` 114 of 114, `classic-party-check.mjs` 117 of 117, `classic-dc-check.mjs` 124 of 124. In an earlier run the walk's Undo of a payment was refused once; it has not come back since, and the walk now says who it is signed in as if it does.
- `npm test` 1590 of 1592 and `npm run db:verify` 295 of 297: the 2 that fail are the grant tests of `tests/db/products.test.ts`, failing on main since 011 (its grants on `quotes_quote_no_seq`, left to the owner). Typecheck clean; lint 0 errors and the 3 warnings of `party-master.test.ts` from step 3; `tests/billing-math.test.ts` still has its SHA-256.
- First loads, measured by the new `handoff/practice-copy/first-loads.mjs` (Next 16's build prints no sizes): `/money` 158.7 KB, a bill's page 165.0, `/customers` 151.4, `/dispatch` 150.5, `/home` 148.6. `/billing` had gone to 170.06 KB, 62 bytes over its 170: the bundler keeps a shared file whole, so the bill screen also carried `spreadMoney` and `summarizePosting` (673 bytes gzipped), which only the payment screens use. Their seven error sentences became two short ones (`OWN_KEYS`, `MISFIT`: they only ever catch a mistake in the code that calls them), and `/billing` is 169.98 KB, 18 bytes inside. The next thing added to code the bill screen loads needs room made first.
- Found by the check and mended: after Find the cursor was not on New, because reading the party's advance held every button busy, and a busy button has no Alt letter and cannot take the cursor; the advance (the purple box, only shown) is now read without holding them.
- Even then the cursor was sometimes left on nothing after Find: the pay check failed once on it, and a Find done 30 times missed 4, also with the CPU four times slower. Every Classic screen put the cursor in one animation frame, and React had not always drawn the found payment by then, so New still had no Alt letter. `focusLater` (`components/classic/focus-later.ts`, tested in `tests/focus-later.test.ts`) tries each frame until the target can take the cursor, for at most a second; the newest request wins, and a key or mouse press leaves the cursor to the person. The invoice, party, challan and payment screens use it; the same Find then missed 0 of 60. The party check's one miss of the cursor on Name in an earlier run fits the same cause.
- Found by the check and mended: at 1024 px the head took more lines, the list under it shrank to its heads with its find box out of its frame, and the posting was wider than its box (602 px in 560). On a 768 px high window the list showed one payment or none: the screen had a fixed height and the page kept 56 px empty under it. Now the screen fills the window and the list and the party list take what is left (size containment, so their rows never make the page taller); the posting is 164 px high on a 768 window, five rows from 798; below 68rem the party list is 200 px wide and the posting's cells narrower; the list's heads stay on one line. At least three payments of the list show whole from 1024 to 1366 × 768, six at 1536 × 864, and the page fits the window from 1280 × 768.
- A test for the last review point (`tests/db/receipts.test.ts`): a bill that a payment over two bills paid is not cancelled until that payment is deleted; then it is, and the payment's other bill owes again.

Choices made while building, beyond the owner's answers:

- `referenceProblem` became `payCheck` / `payProblem`: one check in the screen's order (party, amount, date, a future date, the number every way but cash needs) that names the box to go back to; `PayWhy` says why, `PAY_SAY` and `money-in.ts` say it in Durga's words or easy English.
- What the screen shows is what it sends: `typedPlan` posts the typed amount with `spreadMoney`, `shownOf` sends that posting as `shown`, and `postedAsShown` compares Advance Post's answer with the posting the question showed.
- The Advance Post question first shows its posting in the grid (the bills it pays and the advance left), then asks Durga's "Are you Sure To Save".
- A found payment has New open beside Delete (`openButtons(…, { also })`): a payment has no Edit or Print yet, and New is the next thing done after looking one up.
- The Classic list reads `/api/receipts`, newest first, Durga's columns; the posting's foot names the party: "… · Siruvani Motors owes 0.00".
- An opening balance in the party's favour (a minus) is not put on bills; it stays on the Party Master as it was.
- Money taken with a bill (`paid_now`) needs no number: the bill screen takes cash and UPI at the counter as before; the receipt the trigger makes carries what was typed.
- `record_receipt` answers the number, what was kept and the advance, not the lines: the screen reads the payment again to show it.
- The month book's Receipts sheet has a line per payment with its status (DELETED for a deleted one), and `MonthData` reads receipts and their parties.
- The bill page shows each payment's number and, for money from an advance, "Kept from payment …" with no Undo: that money goes only with its own payment, deleted in Classic's Payment Entry.
- `shortBillNo` moved to `entry-mode.ts`, shared by the invoice, the challan and the payment screens.
- The Customers page and the bill screen's customer glance count a balance as `customer_balances` does now: the opening balance still owed, the bills, less the advance ("less ₹… advance"; "advance" when the party paid ahead).
- `fill.mjs` gives every non-cash payment a UTR; the opening balance of the check's party is set by `classic-pay-check.mjs` itself, so the other walks keep their figures.

Limits accepted:

- A payment that went only to the opening balance or the advance has no bill page, so the phone cannot delete it: Classic's Payment Entry does.
- Home's "To collect" stays bills only, as before.
- The bill page's Undo still shows to staff, as before; the database refuses it (owner only).
- Cancelling a bill paid from an advance means deleting the payment the advance came from, and typing that payment again.
- At 1024 and 1093 × 768 the page is 59 px taller than the window: the head takes two more lines.
- Print stays grey, Payment For has only SALES, and a payment has no Edit: delete it with a reason and enter it again.
