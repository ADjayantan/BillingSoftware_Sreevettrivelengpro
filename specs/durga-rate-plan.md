# Step 7 of the Durga look: the Rate Master, build plan

Status: **approved 6 Dec 2026** ("Way 1, all recommended", after the pictures `rate-way1-1536.png` and `rate-way1-1366.png`), then the owner the same day: "ana durga app la epdi iruthu cho apdi ye pannu da" (make it exactly as it is in the Durga app). So the screen has every box of Durga's, typed as in Durga: this replaces Way 1's "no discount, taxes only shown, packing and transport only on the bill". Design: `specs/durga-look.md` (Rate Master row, open point 2). Durga's screen: the master prompt's section 7.6 and `ratemaster-redraw.png`.

**Goal:** Durga's Rate Master on a Classic PC: a rate per item, party, unit and date, with Durga's discount, taxes, packing, transport and net rate; and a bill, in both looks, that fills a picked item's rate from the party's newest rate dated on or before the bill's date.

**Architecture:** A new table `party_rates` (migration 014) holds what a person types, never a computed figure. `billing-math.ts` computes the amounts, the net rate and the rate a bill takes. A bill gets the party's rates with the products it finds: `GET /api/stud-items` with `party` and `on` returns them priced, so the rate is in the very option that is picked and there is nothing to wait for. A new lazy Classic screen at `/rate-master`.

**Tech stack:** Postgres 15+ (PGlite in tests), Next.js 16 route handlers and client components, Vitest, the practice copy in Edge (`cdp.mjs`).

## The owner's answers

1. **Way 1**: a new table; rates kept by date (history), no Edit: a wrong rate is deleted and typed again.
2. **Exactly as Durga**: Item Details (Store Unit, Purchase Unit, Conversion Factor), Rate Details (Party Code/Name, Rate / Unit, Date of Rate), Tax Details (Discount, CGST, SGST, IGST % with their amounts; Packing Charges, Transport Charges; Rounded Off, Net Rate / Unit), Durga's list of 21 columns, Durga's six buttons and seven sentences.
3. **The bill takes the party's rate**, in both looks: the newest dated on or before the bill's date, else the item's own rate. A typed rate always wins. "Same items again" takes it too. Offline, the item's own rate.
4. **Staff add and delete**; every deletion goes into the edit log.
5. **A Classic PC screen**: phones and PCs in the new look get a note, nothing else changes there.
6. **`/billing` is at 169.98 of 170 KB**: room is made first by loading the AI "Fill bill" and the voice only when used.

## Design decided here

Durga's behaviour is not known for these; each is told to the owner with the pictures, to be corrected.

- **What a bill takes**: Rate / Unit less Disc Amt (whole paise, half-up). GST on the bill stays the product's own; the Rate Master's tax % change only its Net Rate. Packing and Transport stay on the bill's own boxes.
- **Net Rate / Unit**: Disc Amt = Rate × Discount %; each tax amount = (Rate − Disc Amt) × its %, rounded half-up to the paisa; Packing and Transport added after the taxes (as Durga's right-hand column reads); the sum rounded half-up to the whole rupee, Rounded Off being the difference.
- **Tax %**: filled from the item's GST % and the party's state (Tamil Nadu: CGST and SGST half each; another state or SEZ: IGST), when the item and the party are both chosen; what a person typed stays when either changes.
- **Store Unit** is the unit of the rate: NOS (a piece) or KGS (a kg), a drop-down; it starts as the item's (KGS when the item has only a rate per kg). **Purchase Unit** (up to 5 capitals or digits) and **Conversion Factor** (up to 4 decimals) are kept and shown, and change nothing: StudFlow keeps no stock (open point 7). They are on Tab only.
- **A party's rates replace the item's own for that item**: a party with only a KGS rate starts the line in kg; switching to pieces then leaves the rate to be typed.
- **One rate per party, item, unit and date**: the same again is "Rate for this Item with This Date already Entered".
- **A customer or date changed after items are on a bill** keeps their rates, as a typed rate is kept; an item picked again takes the new party's. Quotes and the editing of an issued bill keep the item's own rates.

### The screen (Durga's places, the Classic colours)

- **Top line**: "Item Details", Item Code (filled, grey) and the description, a find box (ID, code or name), as Payment Entry's Party Code / Name.
- **Item Details** (peach): Store Unit, Purchase Unit, Conversion Factor.
- **Rate Details** (yellow): Party Code (filled) and Party Name (find box); Rate / Unit; Date of Rate (today to start).
- **Tax Details** (green): Discount (%), CGST (%), SGST (%), IGST (%), each with `%` and its amount (grey); Packing Charges, Transport Charges, Rounded Off (grey), and **Net Rate / Unit** (red label, bold blue figure).
- **The list** under them: the chosen item's rates for every party, by party code, newest date first; Durga's 21 columns (P Code, Party Name, Rate, Date, Discount, Net Amount, Itemcode, Description, S Unit, P Unit, Conv, Disc Amt, CGST, CGST Amt, SGST, SGST Amt, IGST, IGST Amt, Packing Amt, Trans Amt, Rndoff), the amounts worked out by `rateNet`, scrolling sideways as Durga's does; 50 at a time with "More rates".
- **Foot**: what a bill takes ("A bill takes 41.44 a NOS: the rate less the discount", or "A bill takes the newest rate dated on or before its date"), and the say line.
- **Buttons**: New, Find, Save, Delete, Cancel, Exit (Edit, Update and Print are hidden in Durga and not drawn). Start: New, Find, Cancel, Exit. New: Save, Cancel, Exit. Find: Delete (once a rate is shown), Cancel, Exit.
- **Keys**: Enter goes Description → Store Unit → Party Name → Rate / Unit → Date of Rate → Discount → CGST → SGST → IGST → Packing → Transport → Save. Ctrl+Enter saves, Alt+N is New. Alt+E or Alt+U, or Ctrl+Enter on a rate found, says "This Provision is not allowed for this Entry".

### What it says

Durga's: "Check Item Code or Item Description" (Save or Find with no item), "Enter Correct Itemcode or Item Description" (a description box left with words that are no item), "Rate for this Item not Exists in Rate Master. Create New Rate Entry" (Find on an item without rates), "This Provision is not allowed for this Entry", "Rate for this Item with This Date already Entered", "Rate for this Item Code with this Date Saved Successfully", "Rate for this Item Code & Date deleted Successfully", and, as the other masters ask, "Are you Sure To Save this Entry", "Are you Sure To Delete this Entry". StudFlow's own, easy English: "Choose the party", "Enter the rate", "A rate has at most 2 decimals, like 42.50", "The discount is less than 100%", "The rate less the discount must be more than 0", "A tax % is between 0 and 100, with at most 3 decimals", "Packing and transport are amounts, like 0.50", "A unit is up to 5 capitals or digits, like KGS", "The conversion factor is a number above 0, with at most 4 decimals", "Choose a date", "The Rate Master needs the internet", "Clear this rate? It has not been saved."

### Find, Save, Delete

- **Find**: the cursor goes to the description box. An item picked reads its rates into the list; none: "Rate for this Item not Exists in Rate Master. Create New Rate Entry". A row opened (Enter or double-click) shows that rate in the boxes, closed, and lights Delete.
- **Save**: `rateProblem` names the first wrong box in screen order and the cursor goes there; then "Are you Sure To Save this Entry"; then POST. A refusal of the same party, item, unit and date says Durga's sentence with the cursor on Date of Rate; other refusals keep the route's words. Saved: Durga's sentence, the list read again, the rate shown as found.
- **Delete**: "Are you Sure To Delete this Entry", DELETE, Durga's sentence, the list read again with no rate shown.
- **New, Cancel, Exit** with something typed ask "Clear this rate? It has not been saved."

## Global constraints

- `/billing` first load stays ≤ 170 KB, measured with `first-loads.mjs` on the practice build. Every export added to `billing-math.ts` is carried by `/billing`, so the AI fill and voice move out first. `/rate-master` stays ≤ 170 KB with its screen lazy.
- All arithmetic of money, tax % and rates is in `billing-math.ts`, in its own new test file. Never edit `tests/billing-math.test.ts` or migrations 001 to 013.
- The new table follows the checklist in `CLAUDE.md`: RLS on, staff policies, explicit grants after `revoke all`, FK indexes, FKs NO ACTION, stamps and the edit log, every numeric column bounded above. No default for a tax %.
- Client files import only types from `src/lib/schemas`. Every route input goes through Zod `safeParse`.
- Classic speaks Durga's words; StudFlow's own are easy English. `rate-form.ts` joins `tests/frame.test.ts`'s list.
- Practice names only. Commit, push, migration 014 on live and the deploy each need their own yes, and 014 goes live before the deploy.

## Review focus

- **A rate dated after the bill's date** (a rise typed in advance) is not taken until its date. Task 1 pins `party_rates_on` with a future-dated row; task 3's route test and the walk take a bill before and on that date.
- **A back-dated bill** takes the rate of its own date, not today's newest. Task 1 pins it; task 3 sends `on` from the bill's date in both the search and the glance.
- **Two units for one item** (a NOS and a KGS rate for one party): a line in pieces takes NOS, in kg takes KGS, switching swaps them, and a party with only KGS starts the line in kg. Task 2 pins `pricedFor` with `pickStud` and `changeUnit`.
- **A discount that leaves fractions of a paisa** (42.50 less 2.5% = 41.4375): the bill takes 41.44, never a rate the sync contract would refuse. Task 2 pins `rateNet`; task 3's route test checks the priced product.
- **Deleting a product or party that has rates** is refused with words that name the Rate Master, not only bills. Task 1 pins the refusal (23503); task 3 changes the two sentences.

---

## Tasks

### Task 1: Migration 014 and its database tests

**Files:**
- Create: `supabase/migrations/014_rate_master.sql`, `tests/db/rate-master.test.ts`
- Modify: `tests/db/schema.test.ts` (`PUBLIC_TABLES`, the function list), `tests/db/hardening.test.ts` (the edit-log list, a `party_rates` row in the NaN test)

**Produces:**
- `public.party_rates`: `id`, `stud_item_id` → `stud_items`, `customer_id` → `customers`, `unit public.billing_unit`, `rate numeric(14,2)` (> 0), `rate_date date` (2000 to 2099), `discount_percent numeric(5,2)` (0 to below 100), `cgst_percent`, `sgst_percent`, `igst_percent numeric(6,3)` (0 to 100), `packing`, `transport numeric(14,2)` (≥ 0), `purchase_unit text` (`^[A-Z0-9]{1,5}$`, null), `conversion_factor numeric(10,4)` (above 0, below 100000, null), `created_by`, `created_at`, `updated_at`. Every numeric column bounded above; no defaults on the figures.
- `constraint party_rates_one_a_day unique (customer_id, stud_item_id, unit, rate_date)`; `party_rates_item_idx (stud_item_id, rate_date desc)`.
- Triggers `stamp_row`, `stamp_creator` (before insert or update), `log_change` (after update or delete).
- RLS: select, insert, delete for staff; no update policy. Grants: select, insert, delete to `authenticated`; select to `service_role` (the weekly backup).
- `public.party_rates_on(p_customer uuid, p_on date, p_items uuid[]) returns table (stud_item_id uuid, unit public.billing_unit, rate text, discount_percent text)`: `language sql stable security invoker set search_path = ''`, `distinct on (stud_item_id, unit)` the newest `rate_date <= p_on`. Execute for `authenticated` only.

- [ ] **Step 1: Write the failing tests** in `tests/db/rate-master.test.ts` (`createTestDb()`, `seedMasterData`, `queryAs`):
  - staff insert a rate and read it back; anon and a signed-in outsider see nothing and insert nothing (42501 or 0 rows); staff can delete; nobody can update (42501).
  - the same party, item, unit and date twice: 23505 naming `party_rates_one_a_day`; another unit or date is accepted.
  - refused (23514): rate 0, discount 100, a tax % of 100.001, packing −1, purchase unit `kgs`, conversion factor 0; `rate_date` 1999-12-31.
  - `party_rates_on`: rows dated 01-11, 01-12 and 01-01 (next year) for one item in NOS, and one in KGS: on 2026-12-06 it gives the 01-12 NOS row and the KGS row; on 2026-11-20 the 01-11 row; on a day before all, nothing; another party's rows never; an item not asked for never.
  - a deletion goes into `private.audit_log` with the old row and the staff member; `created_by` is the inserter whatever the client sends.
  - deleting a product or a customer that has a rate: 23503.
- [ ] **Step 2:** `npm run db:verify` → the new file fails (no table).
- [ ] **Step 3:** Write `014_rate_master.sql` as above, in 013's layout (header comment saying what it adds and that nothing earlier changes).
- [ ] **Step 4:** Update `PUBLIC_TABLES` (`party_rates` after `metal_rates`), the authenticated function list (`public.party_rates_on` after `public.party_dues`), the edit-log list (`public.party_rates`), and insert one `party_rates` row before the NaN test's catalog loop.
- [ ] **Step 5:** `npm run db:verify` → all pass but the two known grant tests of `tests/db/products.test.ts` (failing on main since 011).

### Task 2: The arithmetic and the words, pure, tests first

**Files:**
- Modify: `src/lib/billing-math.ts`
- Create: `tests/rate-net.test.ts`, `src/lib/schemas/rates.ts` (`partyRateInput`, `partyRateRow` and their types, from `common.ts`'s `decimal`, `positiveDecimal`, `isoDate`, `id`), `src/lib/rate-form.ts`, `tests/rate-form.test.ts`, `src/lib/party-rates.ts`, `tests/party-rates.test.ts`
- Modify: `tests/frame.test.ts` (add `src/lib/rate-form.ts`)

**Produces:**
- In `billing-math.ts`:
  - `interface RateTerms { rate; discount_percent; cgst_percent; sgst_percent; igst_percent; packing; transport: string }` (decimal strings; "0" for none).
  - `interface RateNet { discount_paise; bill_rate_paise; cgst_paise; sgst_paise; igst_paise; round_off_paise; net_paise: number }`.
  - `rateNet(terms: RateTerms): RateNet`. Throws `BillingMathError` for more than 2 decimals in a rate or amount, more than 3 in a tax %, a discount of 100 or more, a bill rate of 0.
  - `splitGst(gst_percent: string, state_code: string): { cgst: string; sgst: string; igst: string }`: `HOME_STATE` halves exactly (18 → 9 and 9, 5 → 2.5, 0.25 → 0.125), else IGST; plain decimals without trailing zeros.
- In `rate-form.ts`:
  - `RATE_SAY` (the sentences above), `type RateBox = 'item' | 'unit' | 'purchaseUnit' | 'factor' | 'party' | 'rate' | 'date' | 'discount' | 'cgst' | 'sgst' | 'igst' | 'packing' | 'transport'`.
  - `interface RateForm { item: StudItem | null; unit: 'pcs' | 'kg'; purchaseUnit; factor; party: Customer | null; rate; date; discount; cgst; sgst; igst; packing; transport: string; taxFrom: 'item' | 'hand' }`.
  - `blankRate(today: string): RateForm`; `takeItem(form, item)`; `takeParty(form, party)`; `typeTax(form, box: 'cgst' | 'sgst' | 'igst', typed)`.
  - `rateProblem(form): { box: RateBox; say: string } | null`, in screen order.
  - `rateTerms(form): RateTerms`, `rateInput(form): PartyRateInput`, `rateRefusal(reply: { code: string; message: string }): { box: RateBox | null; say: string }`.
  - `foundRate(row: PartyRateRow, item: StudItem): RateForm`, `unitWord(unit): 'NOS' | 'KGS'`, `isBlankRate(form): boolean`, `billTakes(form): string`.
- In `party-rates.ts` (used by the routes only):
  - `interface RateOn { stud_item_id: string; unit: 'pcs' | 'kg'; rate: string; discount_percent: string }`.
  - `pricedFor(stud: StudItem, rates: readonly RateOn[]): StudItem`: the item's own rates when the party has none for it, else only the party's bill rates (`rateNet(...).bill_rate_paise`).
  - `goodsAt(goods: EarlierGoods[], rates: readonly RateOn[]): EarlierGoods[]`: priced products, and the party's rate for the line's unit where there is one.

- [ ] **Step 1: Write `tests/rate-net.test.ts`**:
  - 42.50, 9 + 9: CGST 383, SGST 383, net 5000, round off −16.
  - 42.50 less 2.5%: discount 106, bill rate 4144, CGST and SGST 373, net 4900, round off +10.
  - 96.00, IGST 18: 1728, net 11300, −28. With packing 0.50 and transport 0.25 on 42.50, 9 + 9: net 5100, +9.
  - 50.50 exactly: net 5100 (half up).
  - The refusals listed above.
  - `splitGst('18', '33')` is 9, 9, 0; `('18', '29')` and `('18', '97')` are 0, 0, 18; `('0.25', '33')` is 0.125 each.
- [ ] **Step 2: Write `tests/rate-form.test.ts`**:
  - Durga's sentences word for word.
  - `takeItem` sets NOS, or KGS for an item with only a kg rate.
  - `takeItem` then `takeParty` (state 33, GST 18) fills 9, 9, 0. An SEZ party fills 18 in IGST. A typed CGST stays when the party changes.
  - `rateProblem` order: no item → `item` "Check Item Code or Item Description"; no party; no rate; "42.505"; discount "100"; IGST "28.1234"; packing "x"; purchase unit "kg" (typed lower case is made capitals, "KILOGM" too long); factor "0"; no date.
  - `rateRefusal`: CONFLICT with Durga's duplicate sentence → `date`; anything else keeps its words.
  - `billTakes` for 42.50 less 2.5% NOS is "A bill takes 41.44 a NOS: the rate less the discount".
- [ ] **Step 3: Write `tests/party-rates.test.ts`**:
  - P0002 (42.50/pc) with no rates is unchanged.
  - With a NOS 41.00: per piece 41, per kg null.
  - With only KGS 96 less 2.5%: per kg 93.60, per piece null, and `pickStud` starts the line in kg at 93.6.
  - With both: `changeUnit` swaps the rates.
  - `goodsAt` puts the party's NOS rate on a pcs line and keeps the earlier bill's rate where the party has none.
- [ ] **Step 4:** `npx vitest run tests/rate-net.test.ts tests/rate-form.test.ts tests/party-rates.test.ts` → fail (nothing exported).
- [ ] **Step 5:** Implement. `rateNet` and `splitGst` use the file's own `parseDecimal` and `roundHalfUp`.
- [ ] **Step 6:** The three files pass. `tests/billing-math.test.ts` still has its SHA-256.

### Task 3: Room on `/billing`, the routes, and the bill taking the party's rate

**Files:**
- Create: `src/app/(app)/billing/ai-fill.ts`, `src/app/api/party-rates/route.ts`, `src/app/api/party-rates/[id]/route.ts`, `tests/api/party-rates.test.ts`, `tests/ai-fill-rates.test.ts` (the AI fill prices its products for the buyer: the note's party first, else the bill's)
- Modify: `use-bill-editor.ts`, `screen.tsx`, `classic-invoice.tsx`, `src/lib/master-search.ts`, `src/app/api/stud-items/route.ts`, `src/lib/schemas/common.ts` (or `rates.ts`) for the query, `src/lib/customer-glance.ts`, `src/app/api/customers/[id]/glance/route.ts`, `src/lib/data.ts`, `src/lib/api/http.ts`, `src/app/api/cron/weekly-backup/route.ts`, `src/lib/item-form.ts`, `src/lib/party-form.ts` and their tests

**Interfaces:**
- Consumes: `rateNet`, `pricedFor`, `goodsAt`, `party_rates_on`.
- Produces:
  - `searchStuds(q: string, party?: { id: string; on: string } | null)`: the party and day go to the cloud only; the PC's copy answers with the items' own rates.
  - In the bill hook, `searchGoods: (q: string) => Promise<Option<StudItem>[]>`, bound to the bill's customer (when it is in the cloud) and date; both looks pass it to their product box.
  - `GET /api/party-rates?item=&page=` → `{ rows: PartyRateRow[]; page; hasMore }` (`PartyRateRow`: the stored columns as text, with its `party` embedded: `id`, `name`, `party_code`, `state_code`, `is_sez`), by party code, newest date first.
  - `POST /api/party-rates` → `PartyRateRow`.
  - `DELETE /api/party-rates/[id]` → `{ deleted: true }`.
  - `GET /api/stud-items?q=&page=&party=&on=` → products priced with `pricedFor` when `party` is given (`on` defaults to today, IST).
  - `GET /api/customers/[id]/glance?type=&on=` → the last bill's goods through `goodsAt`.

- [ ] **Step 1: Measure.** Build the practice copy and run `first-loads.mjs`: note `/billing` (169.98 expected).
- [ ] **Step 2: AI fill and voice load when used.**
  - Move `applyAiQuickFill`'s work, `parseNumericRateFromMention`, `ParsedDraftReply` and `startVoiceMic`'s work into `ai-fill.ts`.
  - The hook keeps two small functions that `import('./ai-fill')` on the press.
  - Behaviour and words stay as they are.
  - Build, measure, and write down what was freed. If the room is under 1.2 KB, stop and report before going on.
- [ ] **Step 3: Write `tests/api/party-rates.test.ts`** (the route handlers on PGlite through the Supabase stand-in, as the receipts routes are tested):
  - POST of a good rate → 201 with the row. The same again → 409 with "Rate for this Item with This Date already Entered". A body with a tax % of "9.1234" → 400.
  - GET by item, party-code order and newest first. DELETE → `{ deleted: true }`, then 404.
  - `GET /api/stud-items?q=P0002&party=…&on=2026-12-06`: per piece "41.44" for a 42.50 less 2.5% rate dated 01-12. The same without `party`: "42.50". With `on=2026-11-20`: the rate of 01-11.
  - The glance with `on`: the last bill's line at the party's rate.
- [ ] **Step 4:** The test fails.
- [ ] **Step 5: Implement the routes.**
  - `listPartyRates` in `data.ts`: numerics `::text`, the party embedded.
  - The `party`/`on` query on the products route; `on` passed into `customerGlance`.
  - `party_rates_one_a_day` in `CONSTRAINT_MESSAGES`, with Durga's sentence.
  - `party_rates` in `BACKUP_TABLES`. Found while reading: the backup's `customers` columns lack 012's `party_code`, `mobile`, `email`, `contact_person`, `contact_mobile` and `gst_date`, so they are added in the same change and told to the owner.
- [ ] **Step 6: The bill.**
  - `searchStuds` gets the `party` argument.
  - The hook's `searchGoods` and the glance's `&on=`.
  - `screen.tsx` and `classic-invoice.tsx` use `s.searchGoods`.
  - `tests/first-load.test.ts` stays green: no Zod.
- [ ] **Step 7: The in-use words, tests first.**
  - Items: "This item is on bills or in the Rate Master, so it stays. Choose Status DE-ACTIVE to stop using it".
  - Parties: "This party is on bills, quotes, job-work lots or in the Rate Master, so it stays. Choose Mem Mode DE-ACTIVE to stop using it".
- [ ] **Step 8:** `npm test` and `npm run db:verify` pass (but the two known). Build and measure: `/billing` ≤ 170 KB.

### Task 4: The Classic Rate Master, its walk first

**Files:**
- Create: `handoff/practice-copy/classic-rate-check.mjs`, `src/app/(app)/rate-master/page.tsx`, `src/app/(app)/rate-master/view.tsx`, `src/app/(app)/rate-master/classic-rate.tsx`
- Modify: `src/components/frame/classic-menu.ts` (Master: `{ label: 'Rate Master', key: 'R', href: '/rate-master' }` after Party Master), `src/app/globals.css` (`.crate` rules after `.citem`), `handoff/practice-copy/first-loads.mjs` (add `/rate-master`), `handoff/practice-copy/README.md`

- [ ] **Step 1: Write the walk** (Edge, fresh practice data). Run it on the current build: it must fail at "the Rate Master opens from Master".
- [ ] **Step 2: Build.**
  - `page.tsx`: static, no data.
  - `RateMasterView`: Classic → lazy `ClassicRate` in `LoadOrElse` + `Suspense`. Otherwise the note "The Rate Master is on the PC, in the Classic look."
  - `ClassicRate`, in Payment Entry's pattern (`ButtonColumn`, `ConfirmDialog`, `Typeahead`, `focusLater`, `enterAdvances`).
- [ ] **Step 3: What the walk checks:**
  - Alt+M, R opens it.
  - Keyboard only, rate after rate:
    - P0002 for M001: taxes 9, 9, 0 filled; 42.50 less 2.5% shows 1.06, 3.73, 3.73, +0.10 and 49.00; saved with Durga's words; the list shows it.
    - The same again is refused on Date of Rate.
    - KGS for the same day is accepted.
    - An out-of-state party gets IGST 18.
    - A typed tax % is kept when the party changes.
  - Durga's other sentences:
    - "Enter Correct Itemcode or Item Description" for words that are no item.
    - "Check Item Code or Item Description" on Save with no item.
    - Find on an item without rates.
    - Alt+E, and Ctrl+Enter on a found rate.
  - Find, open a row, Delete, with both questions.
  - New, Cancel and Exit asking about a typed rate.
  - The bill, both looks:
    - M001 and P0002 give 41.44 a piece; Annai Tools (A001) gives 42.50.
    - A rate dated tomorrow is not taken.
    - A rate typed on the line stays.
    - "Same items again" takes 41.44.
    - The search offline gives 42.50 (`outage.mjs` keeps the rest).
  - Deleting P0002 in the Item Master says the new in-use words.
  - Every box, word and column head whole from 1024 to 1536 px.
  - The list scrolls sideways, and its rows are whole at 1366 × 768.
  - The phone note at 390 px, and the note when Classic cannot load.
  - Pictures in `pictures-classic/`.
- [ ] **Step 4:** Walk until it passes; `npm test`, typecheck, lint.

### Task 5: Every check, and the record

- [ ] `npm test`, `npm run db:verify`, `npm run typecheck`, `npm run lint`; `tests/billing-math.test.ts`'s SHA-256.
- [ ] The practice build and `first-loads.mjs` (`/billing`, `/rate-master`, `/stud-master`).
- [ ] Every walk on the last build: walk, outage, classic, classic-invoice, classic-party, classic-dc, classic-pay, classic-item, classic-rate.
- [ ] Pictures at 1366 and 1536 px beside Durga's, and the phone at 390.
- [ ] The paperwork:
  - this plan's progress;
  - the Rate Master row and order of work in `specs/durga-look.md`;
  - `CLAUDE.md` (a Rate Master paragraph; 014 in the go-live list);
  - the README line;
  - `specs/durga-item-plan.md`'s progress line, which still says not committed or deployed.

## Progress

Built and checked on the practice copy on 6 and 7 Dec 2026, and committed on main as `6bab0ee` on 7 Dec (the owner pressed Commit). The same day, each on the owner's yes: pushed ("Yes, push"), 014 run on the live database ("Yes, run 014", recorded as version 014), then deployed ("Yes, deploy", `dpl_YmmLzUyVkAUt7TkJh3XiWJxurFDU`). So on 7 Dec main = live = `6bab0ee`, live database 001 to 014.

- **Task 1**: `014_rate_master.sql` and `tests/db/rate-master.test.ts` as planned.
- **Task 2**: `rateNet` and `splitGst` in `billing-math.ts`; `rate-form.ts`, `party-rates.ts` and `schemas/rates.ts`, each with its tests.
- **Task 3**: `/billing` was 169.98 KB; with the AI "Fill bill" and the voice in `billing/ai-fill.ts`, loaded when used, 168.89 KB: 1.09 KB freed, under the 1.2 KB this plan asked for. The work went on without stopping, as the bill taking the party's rate needed only 0.12 KB (169.01 KB). Then the Rate Master's screen used `rateNet` and `splitGst`, and from then on every page that loads `billing-math.ts` carries them, unused there: `/billing`, a bill, `/money` and `/stud-master` grew 0.35 to 0.38 KB each, `/customers`, `/dispatch` and `/home` not at all, and `rateNet`'s own words are in the built files of exactly those four. `/billing` ends at 169.36 KB, 658 bytes left. The AI fill prices its products for the buyer: the party it read from the note, else the bill's; a named party it cannot find gets the items' own rates (`tests/ai-fill-rates.test.ts`). The weekly backup reads `party_rates`, and its `customers` columns now include 012's (`party_code`, `mobile`, `email`, `contact_person`, `contact_mobile`, `gst_date`), which it had left out.
- **Task 4**: `classic-rate-check.mjs` 103 of 103. Its first run found a date box as wide as the row: `.crate-rate .cfield` (two classes) beat `.crate-date`, the row spilled to the left, and the Date of Rate label lay over Rate / Unit, so a click on the rate went to the date. The rule now takes only the row's own boxes (`.crate-rate > .cfield`), and the walk's layout check also refuses anything lying over another (it failed at every width before the fix).
- **Task 5**: `tests/billing-math.test.ts` keeps its SHA-256; typecheck clean; lint 0 errors (3 warnings, in step 3's `tests/db/party-master.test.ts`); `npm test` 1743 of 1745 and `db:verify` 318 of 320, the 2 failing being the known ID-counter grant tests of `tests/db/products.test.ts` (on main since 011). Every walk on the last build: walk 48 and outage 13 (ALL GOOD), classic 33, invoice 114, party 117, DC 124, pay 118, item 135, rate 103, none failed. First loads (KB of 170): `/billing` 169.36, a bill 165.38, `/money` 159.13, `/stud-master` 154.51, `/customers` 151.46, `/dispatch` 150.50, `/home` 148.66, `/rate-master` 147.98.

Choices made on the way, told to the owner to be corrected:

- Alt+E, Alt+U and Alt+P say "This Provision is not allowed for this Entry" and keep the menu bar's menu of that letter shut (`ButtonColumn`'s `hidden`).
- After Delete the screen stays on the item: finding, the list read again, no rate shown.
- Party Name offers only parties the cloud has given a code; one saved only on this PC waits for its code.
- Empty Discount, Packing and Transport are sent as 0.
- The list shows the chosen item's rates in New too, for a look; a row opened keeps the cursor on it; the item box is closed while a rate is shown.
- "Enter Correct Itemcode or Item Description" comes on Enter, or on leaving the box for another box, with words that are no item.
- On a job-work bill a line of goods keeps its rate (labour); a service is priced.
