# The Durga look ("Classic"): plan

Status: **approved 1 Dec 2026** ("Yes, all recommended"); steps 1 to 9 built and live, the last (Durga's Login) on 8 Dec 2026. **8 Dec 2026: Durga only on the PC** (`specs/sign-out-plan.md`): the width alone chooses the look, and the switch is gone. **Later the same day: Durga everywhere** (`specs/durga-everywhere-plan.md`): her look at every width, phones too (laid out 1024 px wide); the new look's frame and screens were removed.

The staff have billed for years in **Durga**, a Windows program (VB.NET + Crystal Reports + SQL Server, ER Software Solutions). The owner wants StudFlow's screens to look and work like Durga on the office PC, so the staff move without retraining. The full description of Durga (every screen, field, Tab order, button, message) is the owner's master prompt `STUDFLOW-MASTER-PROMPT.md`, the 16:41 copy inside `durga-for-studflow.zip`, with `images/<screen>-real.png` (21 real screenshots) and `images/<screen>-redraw.png` (all 40 screens).

**The Durga pictures stay outside this repository.** The real screenshots show real party and item names. Never copy them into the repo, a test, a deployment or anywhere public. Specs name a picture only by its file name.

## What the owner decided (1 Dec 2026, "Yes, all recommended")

0. **Both looks, with a switch.** "Classic" (Durga) is the default on the office PC; phones keep the new look. The new look stays as it is. **8 Dec 2026: Durga only on the PC** (`specs/sign-out-plan.md`): from 1024 px always Durga's look, with no switch; below 1024 px, phones included, the new look. **Later the same day: Durga everywhere** (`specs/durga-everywhere-plan.md`), phones too.
1. Classic is for desktop widths only (1024 px and wider). The phone layout does not change.
2. **Durga's colours** as the Classic theme: pink button panel, green buttons that turn red on focus, peach and yellow boxes.
3. **StudFlow's larger fonts**, with Durga's positions, order and Tab order.
4. **One company.** No company or financial-year choice after login: the year comes from the bill date, as today.
5. Quotes become Durga's **Customer Order**, with pending quantities that later show up in the challan and the bill (see open point 3).
6. **Purchases stay in Expenses & Suppliers**: no Durga Purchase Entry. **Production Entry** only if the owner asks when we get there (it would join Job work).
7. **Bill numbers continue from Durga's last numbers**: on the day of the switch, Durga's last INV and DC numbers of 26-27 open StudFlow's counters (`specs/golive-runbook.md`, section 3).
8. **Durga's message words, with the spelling corrected** ("Frieght" becomes "Freight", "Referrance" becomes "Reference", "You are not allow this Option" becomes "You are not allowed this Option"). Title Case and no full stop, as in Durga.

## What stays

The engine does not change: Supabase tables and RLS, `billing-math.ts` (all money, GST and weight arithmetic), `sync_invoice`, the offline queue and drafts (Dexie), the static `/billing` shell (no data on the server), Drive archive, AI fill, print sheets, WhatsApp drafts, the Excel books, GSTR-1 and the PC app.

Differences kept on purpose (GST):

- **Delete on a bill cancels it.** The number stays, with a reason; receipts are voided first, as today. The button keeps Durga's label "Delete"; its question says what happens.
- **The bill number is given when the bill is saved**, by the database, gapless. Durga fills "last + 1" on New; Classic shows the expected next number as a hint ("given on save"), because two PCs or an offline PC can take a number first.
- Bill dates: today or up to 31 days back, as today (see open point 8).

## What changes: the Classic layer

All of it is new UI code over today's data. It lives beside the new look and is chosen per device, like the company name (`company-name.ts`). The PC app opens in Classic. **8 Dec 2026: Durga only on the PC** (`specs/sign-out-plan.md`): the width chooses, and nothing is kept on the device.

- **Theme.** CSS variables in `globals.css`, in `@layer components`: `--durga-window #F0F0F0`, `--durga-head #FFE0C0`, `--durga-items #FFFFC0`, `--durga-green-box #C0FFC0`, `--durga-btn #008000`, `--durga-btn-focus #FF0000`, `--durga-btn-panel #FFC0C0`, `--durga-net #FFC0FF`, `--durga-cgst #80FFFF`, `--durga-igst #8080FF`, `--durga-state #80FF80`. Text keeps a contrast of at least 4.5.
- **Menu bar** on top (Alt + letter opens a menu, arrows move, Enter opens) and a **status bar** at the bottom: company, financial year, user, online or offline (reuse `frame/net`). Only pages that exist are listed (rule of `frame/menu.ts`).
- **`<ButtonColumn>`**: New, Find, Edit, Update, Save, Delete, Print, Cancel, Exit, in Durga's order and colours. One keydown listener for Alt + letter. Focus red with `:focus-visible`.
- **`useEntryMode()`**: `start | new | find | edit` gives the buttons and fields that are open (prompt section 4.4) and the question texts.
- **Enter as Tab** in Durga's Tab order (extends `enter-advance.ts`); code fields turn to capitals as typed; quantity, amount and phone boxes take only digits and a point.
- **Item grid**: arrow keys move, the Delete key removes the chosen row ("Press Delete Key for Delete Items"), double-click brings a row back to the entry row in Edit mode only.
- **Party list** on the right (Code | Party Name): double-click or Enter picks.
- **Tax box** with a large NET AMOUNT, TN Sales or Other State Sales chosen from the party's GSTIN as today.
- **Question box** in the app: Yes and No, Enter = Yes, Esc = No, Durga's words.
- **Keys and browsers.** In the PC app every Alt key is free. In Chrome and Edge some Alt keys belong to the browser (Alt+D, Alt+F, Alt+E): test each, and say on screen which ones work there.

## Screen by screen

Priority from the prompt (P1 first). "Missing" means data StudFlow does not keep yet: it needs a new migration (010 and 011 are taken, so `012_…` onward), tests, and the owner's yes before it goes on the live database.

### P1

| Durga screen | StudFlow | What changes | Missing | Open |
|---|---|---|---|---|
| Invoice Menu (main window) | `(app)/layout.tsx`, `components/frame/*` | Classic menu bar and status bar on desktop; Durga's menu labels mapped to today's pages (below) | nothing | Exit: close the PC app window or go to Home? |
| Sales Invoice Entry | `billing` (+ `invoices`, `invoices/[id]`, print) | Durga's boxes, Tab order, buttons, item row with Update/Delete, item grid, party list, saved-bills list, Tax box; Save asks, then offers Print; Find shows a saved bill; Edit and Update use migration 010; Delete cancels | bill discount % (needs `billing-math.ts` and the check in `sync_invoice`); "Prepared" time (`created_at` may do); order mode DC and ORDER (needs P2 data) | open points 1, 2, 5, 6, 8 |

Menu labels → pages: Item Master → `stud-master`; Party Master → `customers`; Company → `company`; Invoice → `billing`; Purchase Entry → `expenses`; Payment Entry → `money`; Customer Order → `quotes`; Delivery Challan → `dispatch`; Invoice Print → `invoices`; GSTR-1 → `gstr1`; Excel Books → `books`; the eight reports of step 8 → `reports/<name>` (Classic only, like the Rate Master); Backup → `company#drive`; Utilities → `more`; Rate Master → `rate-master` (step 7: a screen of the Classic look only, so the new look's menu has no entry for it). Pin Code, Stock Ledger and Durga's other reports appear when they are built. "Company Change" is left out (one company).

### P2

| Durga screen | StudFlow | What changes | Missing | Open |
|---|---|---|---|---|
| Party Master | `customers` | Durga's boxes and order; automatic party code (first letter + number, A001) | party code; street, post office, PIN, taluk, district; type (SALES, PURCHASE, ALL); mobile; e-mail; contact person and mobile; GST date | 4 (PIN list) |
| Item Master + Group Master | `stud-master` | **Built in step 6** (`specs/durga-item-plan.md`, Way 1, no migration): Durga's screen with today's product fields (Item Code and the Product ID; HSN, GST %, Description, Status; the size, the weight of a piece and of 1000, the rates) and the list of items under it; an item on a bill is never deleted (Status DE-ACTIVE instead) | item group and product category (Way 1 has no groups); purchase and stock unit with conversion; location; opening stock and date; min, max, re-order level and quantity (stock: its own step, open point 7); Print (grey for now) | 7 (stock) |
| Rate Master | `rate-master` | **Built in step 7** (`specs/durga-rate-plan.md`, Way 1 with every box of Durga's, migration 014): a rate per item, party, Store Unit and date of rate, with Durga's discount, CGST, SGST and IGST, packing, transport, Rounded Off and Net Rate / Unit, worked out by `rateNet`; her 21-column list of the item's rates; New, Find, Save, Delete (no Edit: a wrong rate is deleted and typed again); a bill in both looks takes the party's newest rate dated on or before its date, less the discount; phones and the new look get a note | Purchase Unit and Conversion Factor are kept and shown only (stock: open point 7) | 7 (stock) |
| Delivery Challan Entry | `dispatch` | Durga's DC screen | **a challan before its bill**: today `deliveries.invoice_id` is required, so a DC exists only with a bill | 1 |
| Payment Entry | `money` | **Built in step 5** (`specs/durga-payment-plan.md`, migration 013): Durga's screen; one numbered payment (`REC/26-27/0001`) spread over the opening balance and the bills, oldest first; what is left is kept as advance and used first; Advance Post; Delete (the owner's) with a reason; the reference-used-before check | Print (grey for now); Payment For other than SALES; Edit (a wrong payment is deleted and typed again) | 2 (answered for the advance) |

### P3 to P5

- **Login**: built in step 9 (`specs/durga-login-plan.md`, migration 015; the owner chose Way 2, short user names): Durga's window and words on Supabase sign-in; Enter signs in. **Company Selection**: not built (one company). **Company**: Durga's layout on `company`.
- **Customer Order**: `quotes` becomes orders with lines and pending quantity, pulled into DC and bill ("ORDER" mode). Needs order lines with delivered quantities (open point 3).
- **Production Entry**: only if the owner asks (into `job-work`).
- **Reports** (Invoice Print with copies Original, Duplicate, Triplicate, Transporter, Extra; Sales Register; Sales Report; Sales Invoice Pending; Payment Register, Pending, Invoice-wise; Order Register and Pending; DC Print and Register; Stock Ledger; Item, Party and Pin Code lists): one shared report screen (title strip, Report For, From and To, Screen and Print), each on data StudFlow has. Purchase reports read Expenses. Stock Ledger needs stock (open point 7). Step 8 built eight of them (Sales Register, Sales Report, Payment Register, Payment Pending, Payment Reg - Invoice Wise, DC Register, Party Master, Item Master; `specs/durga-report-plan.md`), each screen as Durga draws it; Invoice Print and DC Print as one range job wait for the PC app to allow it, Sales Invoice Pending and the order reports for orders tied to bills.
- **Password Change**: built (`specs/durga-password-plan.md`, migration 016, 9 Dec 2026; the owner chose Way 1, the old password not asked): Utilities › Password Change, Durga's places and words. **User Entry**: waits, on Supabase Auth and `private.app_users` (open point 9); user names are given in the SQL editor until then. **Backup**: a "Backup now" with a question first, plus the Drive copies. **Pincode Directory**: with open point 4.
- **Not built** unless the owner asks: Purchase Entry (Expenses does it), the old Payment Entry, Payment Post, Process Master, Bill of Material, the payment checker (not on Durga's menu).

## Open points (asked when we reach the screen)

1. Do goods go out on a challan **before** the bill (DC first, bill later)? If yes, `deliveries` must allow a challan without a bill, with its own number at save and pending lines.
2. Do you use the **discount %** on bills, the **Rate Generation** box (Size × Rate, Length, Disc), and the receipt **advance**? *The advance: yes (5 Dec 2026, "Way 2, all recommended"): what a payment does not place is kept as the party's advance, the next payment uses it first, and Advance Post uses it with no new money. The discount %: in the Rate Master as Durga has it (6 Dec 2026, step 7), and a bill takes the rate less it; a discount typed on a bill line, and Rate Generation, are still open.*
3. Customer Order: is it used often, and do orders arrive in parts?
4. **PIN code directory**: may StudFlow carry India Post's public PIN list (about 19,000 rows) so an address fills itself?
5. **Print copies**: Durga asks Original, Duplicate, Triplicate, Transporter, Extra. Which do you print?
6. Freight: Durga has one "Freight Amt" before tax; StudFlow has packing and delivery. Which does the staff fill?
7. **Stock**: does anyone use Durga's stock (min stock, re-order, Stock Ledger)? StudFlow keeps no stock yet.
8. Durga refuses a bill dated before the last bill ("Check Last Invoice Date"). Same rule in StudFlow?
9. **User rights**: Durga has per-screen rights (52 switches). StudFlow has owner and staff. Enough?

## Order of work

One screen at a time, on the practice copy (`handoff/practice-copy/`, made-up data), never on live data. For each step: tests first, all checks (`npm test`, `npm run db:verify`, lint, typecheck, build, first-load JS of `/billing` within 170 KB), pictures at 1366 and 1536 px (the office PC) beside the Durga picture of the same screen, the phone layout unchanged at 390 px, then the owner's OK. Commit, push, deploy and any live migration each with the owner's yes.

1. **Classic shell**: Durga's colours, the menu bar with its Alt keys, the status bar, the Classic switch. No new data. (Built 1 Dec 2026, see below. **8 Dec 2026: Durga only on the PC** (`specs/sign-out-plan.md`): the switch is gone.)
2. **Sales Invoice** in Classic on today's engine (DIRECT mode, today's totals, Find, Edit, Delete as cancel, Print), with the parts every entry screen shares, built where they are first used: the button column, entry modes, question box, Enter and Alt keys of the screen.
3. **Party Master**: today's fields in Durga's layout first; the missing fields after the owner's yes to migration 012.
4. **Delivery Challan** and **Payment Entry**: after open points 1 and 2.
5. **Item Master** (built in step 6 without groups: the owner chose Way 1), then **Rate Master** (built in step 7 with migration 014: the owner chose Way 1, then every box as in Durga).
6. Reports, Login, users, Backup, PIN, as the owner wants. Reports first (step 8, 7 Dec 2026, `specs/durga-report-plan.md`), then Login (step 9, 8 Dec 2026, `specs/durga-login-plan.md`).

Each screen passes the prompt's acceptance list (its section 8): labels and order, Durga's words, buttons and keys, input habits, numbers and dates, StudFlow still working (offline, Drive, print, AI fill), phone unchanged, the owner's OK on a desktop picture.

## Step 1 as built (1 Dec 2026)

- `src/lib/device-look.ts`: the look of this device (`studflow-look` in localStorage; Classic unless the device chose the new look) and `LOOK_SCRIPT`, run in `<head>` before the first paint, so `<html data-look>` is right before anything shows. `src/lib/look.ts` is something else: names and sums on the screens. **8 Dec 2026: Durga only on the PC** (`specs/sign-out-plan.md`): the width alone; the server writes `<html data-look="classic">` and `LOOK_SCRIPT` only takes away the old `studflow-look`.
- `src/components/frame/classic-menu.ts`: Durga's menus, labels and Alt letters, only pages that exist; `classic-bar.tsx` draws it as plain HTML (`<details name="classic-menu">`); `classic-keys.tsx` adds the keys (Alt + letter, arrows, Esc, a letter in an open menu). A page button with `data-alt="<letter>"` wins over the menu, as Durga's buttons do. Alt+D, Alt+E and Alt+F stay the browser's.
- `classic-status.tsx`: company, financial year (by the device's clock), connection, and "New look". The new look has "Classic look" in its top menu from 1024 px. **8 Dec 2026: Durga only on the PC** (`specs/sign-out-plan.md`): "New look" and "Classic look" are gone; the bar ends with Sign out.
- `globals.css`: Durga's colours as `--durga-*`; the Classic rules apply only under `html[data-look='classic']` from 64rem, never in print.
- The frame stays without data; `/billing` stays static.

## Later, only when the owner asks: Durga's data

Customers, items, groups, rates, bills, challans, orders, receipts and opening dues can come over from Durga's database (the prompt's section 10 and Appendix A). Keep Durga's party and item codes: the staff know them by heart. First a fresh backup of Durga, a trial into a practice database, totals checked per year, then the live database only with the owner's yes.
