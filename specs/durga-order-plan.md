# Durga's chain: Customer Order, Delivery Challan before the bill, the whole Sales Invoice

Status: **built and checked on the practice copy, 10 and 11 Dec 2026; then the owner: "deploy all"** (owner: "everything as in Durga", then "ஆமா, ஆரம்பி" to the six-part order of `specs/durga-checklist.md`; this is part 1). The pictures of the Invoice, the challan and the order were sent; a change the owner sends is taken in. Durga's own words, places and messages: the master prompt, sections 7.2, 7.7, 7.12, 7.14, 7.15.

**Goal:** Customer Order → Delivery Challan → Sales Invoice as in Durga: a line of a challan or a bill may come from the party's pending lines, and what is pending is ordered (or sent) less what has gone out already.

**Architecture:** Migration 017 adds orders, the lines of a challan that is made before its bill, and the facts a bill's line needs (Order Mode, Ref No, where it came from, its share of the discount). The database checks every pending quantity; nothing pending is stored. `billing-math.ts` gets the discount. Orders and challans are saved online only; a bill still goes through the queue.

## Decided here (Durga's way wherever Durga says it)

1. **A DIRECT bill takes no DC number** (Durga: the bill itself goes with the goods). The `deliveries` row of such a bill stays, without a number, as its dispatch record (vehicle, LR, where it is). Numbered, one unbroken series: a challan made on the DC screen, and a job-work bill that gives material back. Told to the owner in one line.
2. **Pending** = the order line's quantity less what live challans and live bills took of it; for a challan line, its quantity less what live bills took. Same party, same unit, same product. Over it: "Quantity is Higher than Pending Quantity", on the screen and again in the database.
3. **Order**: `ORD/<FY>/<seq>`, from 1 each year by itself. Delete is a real delete, refused once a challan or a bill uses it. **Challan**: Delete cancels with a reason (GST keeps the number), refused while a live bill has its lines. Edit of either keeps number, date and party; a used line cannot go below what is used, change its product or unit, or be removed.
4. **Discount**: one % on the whole bill, half-up to the paisa on the goods, shared over the goods' lines by largest remainder. `line_total` stays quantity × rate; each line keeps its share; GST is on what is left. Packing and delivery get none.
5. **Refs**: every line has a Ref No and a Ref Date (Durga asks for it); the next line starts with the last one's. The bill's P.O. No. is the lines' different Ref Nos joined with ", ", its P.O. date only when there is one. The bill's D.C. No. is its lines' challan numbers joined.
6. **Tax**: the Tax box's CGST / SGST / IGST % set every line; CGST and SGST are always equal; TN / Other State follows the party (GST fixes it) and cannot be changed. Mixed rates leave the boxes empty. A bill saved with a line without GST %: "Check Tax Details Before Update this Entry".
7. **Transport, Prepared, Dispatched** are kept as typed; the two times are the PC's own clock (no time zone), and start at now.
8. **StudFlow's extras** (due date, packing, freight by, money received, vehicle, note, "Say or type") stay, behind one small button.
9. **Print** of a challan made alone: `/invoices/<its id>/print?challan=1`, because the installed PC app prints only that address.
10. Quotations stay on More; Customer Order takes its place in the menu.
11. Not in this part: a PDF of a challan alone in Drive (its figures are in the weekly backup and the month's Excel).

## Global constraints

- Never edit `tests/billing-math.test.ts` or migrations 001–016. Money, GST and weight arithmetic only in `billing-math.ts`. `/billing` ≤ 170 KB (20 bytes were left; 146.18 KB since the invoice has its own door): lazy parts are loaded when the page is idle, before the offline copy is made, so that a PC offline has them.
- New keys of the sync payload and of the draft are left out when empty (the fingerprint of a bill sent before must not change).
- New tables: the checklist in CLAUDE.md (RLS, explicit grants, FK indexes, `NO ACTION`, stamps and edit log, every numeric bounded). Lock order: order lines, challan lines (by id) → INV → DC → lots.
- Database sentences reach people only through `OWN_SENTENCES`. Every input through Zod. No client import of a Zod module. Easy English; Durga's words where Durga has them.
- Solo, tests first, no subagents.

## Task 1: migration 017 and its database tests

Files: `supabase/migrations/017_orders_and_challans.sql`; `tests/db/orders.test.ts`, `tests/db/challans.test.ts`; existing db tests that expect a DC number on every bill.

- `document_sequences` may hold `ORD`; `private.next_order_seq(fy)` as `next_receipt_seq`.
- `customer_orders`, `customer_order_items`, `delivery_items`: tables, checks, RLS (staff read), writes only through functions.
- `deliveries`: `invoice_id`, `dc_no`, `fiscal_year`, `dc_seq` may be null (the three together; a row without a bill has a number, a party, both snapshots); `customer_id`, `customer_snapshot`, `supplier_snapshot`, `client_challan_id`, `cancelled_at`, `cancellation_reason`, `created_by`. Its guard: identity frozen; a cancelled one cannot change; cancelling only through the function.
- `invoices`: `discount_percent`, `discount_amount`, `transport`, `prepared_time`, `dispatched_time` (`timestamp`), `po_no` up to 200; total identity less the discount. `invoice_items`: `order_mode`, `ref_no`, `ref_date`, `delivery_item_id`, `order_item_id`, `dc_no`, `dc_date`, `order_no`, `order_date`, `source_qty`, `discount_amount`.
- `save_customer_order(jsonb)` → `(order_id, order_no, replayed)`; `delete_customer_order(uuid)`; `save_challan(jsonb)` → `(delivery_id, dc_no, replayed)`; `cancel_challan(uuid, text)`; `pending_lines(customer, mode, except)`; `sync_invoice` redefined (discount, modes, unnumbered dispatch); `goods_to_send`, `home_figures` count challans without a bill.

## Task 2: the discount in the math, the bill's draft and its payload

`InvoiceInput.discount_percent?: string`; `calculateInvoiceDetail` → `discount_paise`, per line `discount_paise` (tests in a new file `tests/discount.test.ts`); `lineValue(quantity, rate)` exported for the grids. Schemas: `draftLine` + `order_mode?`, `ref_no?`, `ref_date?`, `source_id?`; `billDraft` + `discount_percent?`, `transport?`, `prepared_time?`, `dispatched_time?`; `syncResult.dc_no` nullable.

## Task 3: routes, papers, books

`/api/orders`, `/api/orders/[id]`, `/api/deliveries` (POST), `/api/deliveries/[id]` (PUT, DELETE), `/api/pending`. Print (discount row, transport and times, DC and P.O. numbers joined; a challan alone), month book, GSTR-1 (taxable = line less its discount; challans alone in the documents' list), reports (DC Register), weekly backup's tables, quotes' conversion, Home.

## Task 4: Customer Order screen (`/orders`). Task 5: Delivery Challan screen (`/dispatch`). Task 6: Sales Invoice (`/billing`). Task 7: practice copy, walks, sizes, README, CLAUDE.md.
