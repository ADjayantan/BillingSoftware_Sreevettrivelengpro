# Step 4 of the Durga look: the Delivery Challan, build plan

Status: **approved 5 Dec 2026 ("Way 1, all recommended")** after three pictures in the real Classic frame (practice names): a challan found, and for Way 2 a challan made before its bill and the bill made from it later. Design: `specs/durga-look.md` (Delivery Challan). Durga's screen: the master prompt's section 7.7.

## The owner's answers

1. **A challan comes only with its bill**, as today (Way 1): `sync_invoice` makes both, each with its own number. No database change. A challan made before its bill (Way 2) is not built.
2. **Where**: on a desktop in the Classic look, `/dispatch` (Transaction › Delivery Challan, D) is Durga's DC screen; phones and the new look keep "Send goods".
3. **Find** a challan by its number ("14" is this year's DC/26-27/0014) or by party: code, name, bill number or P.O. The list on the right shows the challans newest first, each with where it is as a sign and words (○ Not packed, ▣ Packed, ➜ On the way, ✓ Delivered; ✕ Cancelled).
4. **A found challan** shows its head (DC No., Date, Bill No., Party Code / Name, Deliver to), its goods as the bill has them (Item Code, Description, Qty, Unit, Kg, Rate, Value, HSN, and a foot like "2 items · 91.738 kg · Value 17,650.00 · From bill INV/26-27/0014"), the Dispatch Details (Mode, Vehicle No, Driver, Driver Phone, LR No; Freight as billed, read-only) and Where it is.
5. **Buttons**: Edit, then Update, changes only the Dispatch Details and Where it is ("Are you Sure To Update"; Yes: "Delivery Challan Modified successfully"; No: "Delivery Challan Not Modified"). New (Alt+N) opens a new bill. Delete says a challan is cancelled with its bill and offers to open the bill. Print asks "Do You want to Print This Report" and prints the challan's three copies on A4 (Original for Consignee, Duplicate for Transporter, Triplicate for Consigner). A cancelled bill's challan is found and printed (CANCELLED), never changed.
6. **Words**: Durga's, spelling corrected, without "& Stock" (StudFlow keeps no stock on a challan).

## Constraints

- No migration: 001 to 012 stay as they are. Every read goes through RLS with the cookie session, staff only.
- `/billing`'s first load (169.3 of 170 KB) stays within 170 KB: of what the bill screen loads at once, only `STEP` gains its four signs (the bill's transport boxes load it) and `MODES` an `export` word. The DC screen loads lazily on `/dispatch`, whose first load stays within 170 KB.
- One place for each wording: where goods are (`STEP`, now with its sign), how they go (the bill's transport words), what the paper challan lists (`print-documents.ts`: which lines travel, kilograms, rates).
- Phones, the new look and the bill page keep working: `walk.mjs`, `outage.mjs`, `classic-check.mjs`, `classic-invoice-check.mjs` and `classic-party-check.mjs` keep passing. Every file that speaks is in `tests/frame.test.ts`'s list.

## Tasks

1. **The screen's logic**, pure, tests first: `src/lib/challan-screen.ts` with `tests/challan-screen.test.ts`.
   - `DC_SAY`: Durga's "Enter DC No", "Delivery Challan Modified successfully", "Delivery Challan Not Modified"; StudFlow's "No challan has this number", "No challan found", "The Delivery Challan needs the internet", "Nothing was changed", the vehicle and phone words; `deleteWithBill(invoiceNo)`, `challanFound(doc)` (a cancelled bill's says so), `challanEditing(dcNo)`.
   - `dcNumberOf(text, today)`: "14", "0014" and "dc/26-27/14" are DC/26-27/0014 (a bare number is this financial year's); anything else is null.
   - `challanLookup(typed, rows, today)`: a number opens exactly that challan; else the only one found opens; else the list, with words when it is empty.
   - `challanLines(doc)` and `challanFoot(doc)`: the goods the paper challan lists (no charge lines; a job-work bill's returned lots), with the product ID (P0012), Qty and Unit (PCS or KG) as billed, Kg as on paper, Rate and Value from the bill.
   - `DispatchForm`, `dispatchFromDelivery(delivery)`, `dispatchChanges(delivery, form)` (only what changed: "tn 38 ab-1234" is the stored TN38AB1234; an emptied box clears), `dispatchProblem(form)` (the server's vehicle and phone rules), `freightWords(delivery)`, `deliverTo(doc)`.
   - `STEP` (`goods-steps.ts`) gets each step's sign. `print-documents.ts` exports `CHARGE_LINES`, `kilograms`, `groupWhole` and `oneLine` instead of keeping them to itself (rates: `rateText`, `money.ts`).
2. **Reads and routes**, tests first in `tests/api/routes.test.ts`.
   - `findChallans(db, q, today)` (`data.ts`): a DC number gives that challan; else the party whose code it is (its challans first), then `find_bills` (name, bill number, P.O.); at most 50, newest first. A row: `{ id, dc_no, dc_date, status, invoice_id, invoice_no, customer, cancelled }`.
   - `getChallan(db, deliveryId)`: the bill's document (`getInvoice`) with the party's code and the product IDs of its lines; 404 "Delivery challan not found".
   - `GET /api/deliveries?q=` (new `src/app/api/deliveries/route.ts`) and `GET /api/deliveries/[id]`; `challansQuery`, `challanRow`, `challansFound` and `ChallanDocument` in `schemas/invoices.ts`.
   - `PATCH /api/deliveries/[id]` refuses a cancelled bill's challan (422 `RULE_BROKEN`, as the database refuses a change to a cancelled bill: "Delivery challan of a cancelled bill stays as it is"): a screen opened before the bill was cancelled cannot change it.
3. **The Classic DC screen**: `dispatch/view.tsx` (`DispatchView`: the new look, or the lazy `classic-challan.tsx` where Classic shows, as `customers/view.tsx`); `dispatch/page.tsx` hands it the head and the rows. Modes Start, Find and Edit (no New mode: a challan is never typed here); `openButtons` greys Edit and Delete for a cancelled bill; on Find the DC No. box takes a number or a party; the list on the right (find box, 50 newest, Enter or double-click opens); questions in Durga's box. The `.cdc` rules in `globals.css`: the head green, the goods cyan, the list at every Classic width. The bill's transport words are exported from `transport-fields.tsx`.
4. **Checks**: unit and route tests; `handoff/practice-copy/classic-dc-check.mjs` in Edge (Find by number, code, name and from the list; Edit and Update with a bad vehicle, a bad phone, nothing changed, and a change seen again after Find; Delete opens the bill; Print opens the three DC copies; New and Alt+N open a new bill; a cancelled bill's challan; a phone width shows Send goods); the other walks; the first load of `/billing` and `/dispatch`.

## Progress

5 Dec 2026: tasks 1 to 4 built and checked on the practice copy; not committed, nothing on the live site.

- `tests/challan-screen.test.ts` 18 of 18 and three route tests; `npm test` 1494 of 1496: the two that fail are `tests/db/products.test.ts` finding grants on `quotes_quote_no_seq` (the 011 grants migration the owner holds), failing the same way before this step.
- `classic-dc-check.mjs` 124 of 124 in Edge.
- Found in the pictures: a chosen cancelled row in the list was grey on the blue (1.2 : 1), because the chosen-row rule weighed as much as the cancelled row's grey and came first. The rule now weighs as much as its partner for the row under the cursor (`.ctable tbody tr:focus td`), so a chosen cancelled challan reads white, still struck through; the same holds in the Classic Sales Invoice's bill list, where it was so since step 2b. Three walk checks: chosen, under the cursor, and grey again when left.
- The other walks as before, and again after the fix below: `classic-party-check.mjs` 117, `classic-invoice-check.mjs` 114, `classic-check.mjs` 33, `walk.mjs` 42 and `outage.mjs` 13 (ALL GOOD). Once, run right after a build and four walks, `walk.mjs` missed "Clear empties the bill", a check that reads the box after a fixed 400 ms; run alone it passed. Typecheck clean; lint 0 errors (3 warnings in `tests/db/party-master.test.ts`, from step 3).
- First load: `/billing` 169.4 KB of 170 (169.3 before: the four signs in `STEP`); `/dispatch` 150.5 KB, the challan screen loading after it.
- In the practice data, `fill.mjs` still asks to pack the cancelled bill's challan (DC/26-27/0012); the new guard refuses it (422), so it stays Not packed.

Choices made while building, beyond the owner's answers:

- No grey entry row under the goods: a challan's goods are its bill's, never typed here.
- Delete and the Bill No. link open the bill's page (`/invoices/[id]`), where a bill is cancelled. Opening it in Durga's Sales Invoice is for later.
- Freight in the Classic bill's words: "We pay, on bill", "Customer pays ₹…".
- Kg to the gram on screen (25.500), so the column lines up; the paper trims the noughts.
- The foot adds up the kilograms that are known and says how many lines have none: "4 items · 25.500 kg (3 have no weight) · …" (a bush has no size, so no weight). When every line is weighed it reads as approved.
- Enter, like Tab, lands on the step of Where it is that is checked; the arrows move it; Enter there goes to Update.
- With a challan shown Find is grey, as on every Classic screen: Cancel, then Find. After a Find that lists several, the cursor stays in the DC No. box, as on the Party Master.
- The goods' box is 168 px high on a 768 px window (four lines, more by scrolling in it), so that from 1093 px wide the whole page fits the window: taller, the cursor on Where it is scrolled the head under the menu bar.

Limits accepted:

- Exit while editing drops the edit without asking, as on the other Classic screens.
- A challan open in Edit while its bill is cancelled on another PC: Update is refused in the bill's words and nothing changes; until it is found again, Cancel shows it as it was opened, Edit not grey.
- At 1024 × 768 the page is 60 px taller than the window: the head and Where it is take a second line.
- The list's own box keeps what a Find put in it, as on the Party Master.
- White on the Classic blue (`#0078d7`), every chosen row since step 1, measures 4.50 : 1 (4.499): on the rule's line, left as it is.

## Review focus

- A bare number near 1 April: the year comes from today's IST date, so "14" on 2 April 2027 is DC/27-28/0014; last year's needs its full number.
- Two PCs: Update sends only the boxes changed on this screen, so it never puts back another PC's older vehicle or state.
- A cancelled bill's challan: found and printed with CANCELLED, never changed, also from a screen that opened it before the bill was cancelled.
- Find with nothing typed, a number nobody has, a party code with no challans: the right words, nothing opens, and the list does not keep showing other challans as if they matched.
- At 1024 px, the narrowest Classic width, the buttons, the goods and the list all show; a long party name is cut with … in the list, never drawn under the next column.
