# StudFlow AI — engineering rules

Crash-proof cloud billing & dispatch PWA for a stud-threading / job-work unit in Tamil Nadu (GST state `33`).
`PROJECT_BRIEF.md` is the source of truth for **what** to build; this file locks **how**.

## Delivery process
- Build in 4 sprints. Finish a sprint, verify it, report — then **stop and wait for the owner's explicit go-ahead** before starting the next.
  1. Foundation — Next.js App Router + TS + Tailwind, Supabase clients, `supabase/migrations/001_initial_schema.sql`, `src/lib/billing-math.ts` + Vitest.
  2. Customers CRUD, Stud Master (piece↔kg calculator), Supply + Job-Work billing, Delivery Challan & transport panel, A4 / A5 print views.
  3. Dexie offline queue (`src/lib/offline-db.ts`), idempotent sync on `client_temp_id`, PWA manifest + service worker, server-side PDF + Drive archive (`src/lib/drive-backup.ts`).
  4. `/api/ai/parse-bill`, `/api/ai/margin-check` (Gemini, primary→fallback key in `src/lib/gemini.ts`), `/api/cron/metal-rates`, `/api/cron/reminders`, Telegram sender.
- Done = typecheck + lint + `npm test` green, new behaviour covered by tests, no new advisor/security warnings.

## Architecture
- **Next.js App Router on Vercel.** Server Components by default; `'use client'` only for interactive leaves (forms, Dexie, voice input). Data reads happen on the server; mutations go through Route Handlers (`src/app/api/**/route.ts`) or Server Actions.
- **Supabase** = Postgres + Auth + RLS. All durable data lives in Postgres; the browser only holds drafts and the unsynced queue.
- **AI** = Gemini Flash, server routes only, JSON mode + Zod. No local LLM, no client-side ML/WASM models.
- **Files** = PDFs rendered server-side, archived to Google Drive (`/StudFlow/<FY>/<MM>/…`); weekly DB backup to Drive. Sign-ins, first that exists wins: the Company page's "Connect Google Drive" (migration 009, `specs/drive-button.md`), then `GOOGLE_DRIVE_OAUTH_*` (a person's account, `drive.file` scope, made by `node scripts/drive-connect.ts`), then a service account (Shared Drive only). Archiving starts in `after()`.
- Layout:
  ```
  src/app/                  routes, layouts, route handlers
  src/components/           UI (server by default); frame/ = Durga's menu bar, status bar and keys (around every
                            page, without data); load-screen.tsx: a Durga screen loaded when opened
  src/lib/billing-math.ts   ALL money/tax/weight arithmetic (pure)
  src/lib/bill-form.ts      billing screen state → draft (pure); bill-draft.ts: draft → sync payload
  src/lib/customer-form.ts  a new customer typed inside a bill (pure); customer-match.ts: who it may already be;
                            add-customer.ts: "Save & use"; counter-customer.ts: the server side of it
  src/lib/products.ts       product names, IDs, finding (pure); product-form.ts: the Item Master's product (pure)
  src/lib/print-documents.ts  what an issued bill and its challan say (pure); bill-sheets.ts: the owner's bill drawn
                            from it; sheet.ts, text-width.ts, bill-art.ts: pen, measuring, gear and Vel (pure);
                            components/sheets.tsx → SVG, sheet-pdf.ts + latin.ts → PDF
  src/lib/schemas/          Zod schemas; client components import their *types* only
  src/lib/api/http.ts       route wrapper: session, Zod, error shape, SQLSTATE → HTTP
  src/lib/data.ts           all reads (numerics cast `::text`); src/proxy.ts refreshes the session
  src/lib/bill-state.ts     the state of a bill in words; goods-steps.ts, queue-note.ts, pay-ways.ts likewise (pure)
  src/lib/payment-screen.ts Durga's Payment Entry: what it finds, shows and sends (pure); money-in.ts: the same
                            payments in easy English, on a bill's page
  src/lib/order-form.ts     Durga's Customer Order (pure); challan-form.ts: her Delivery Challan; goods-entry.ts: the
                            entry row of both; classic-entry.ts: her Sales Invoice's; pending.ts: what is pending
  src/lib/invoice-door.ts   the one door to the Sales Invoice's code, as offline.ts is the offline engine's
  src/lib/password-form.ts  Durga's Password Change: its words and the password's length rule (pure);
                            signed-in.ts: who is signed in (016)
  src/lib/gst-check.ts      Verify & Add: a GST No checked through our own route; gst-add.ts: the party made of it;
                            gst-lookup.ts: the GST service itself (server-only)
  src/lib/supabase/         server.ts (cookie session → RLS), client.ts (browser), admin.ts (secret key, cron/admin only)
  src/lib/offline-db.ts     Dexie tables + atomic moves; offline-sync.ts (queue), master-cache.ts (copy),
                            offline-client.ts (browser wiring). Load ONLY through offline.ts (lazy)
  public/sw.js              caches /billing's own files; never an API reply or a page with data
  src/lib/xlsx.ts           .xlsx writer (pure, no library); month-workbook.ts: one month as a book (pure);
                            month-data.ts: its reads; month-books.ts: the worker; drive-workbook.ts: its Drive file
  src/lib/{gemini,drive-backup,telegram}.ts   server-only integrations
  desktop/                  the PC app (Electron, its own npm project): src/policy.ts = every rule (pure, tested from
                            tests/), main.ts applies them, preload.ts = the bridge; src/lib/desktop.ts is its page side
  supabase/migrations/      append-only SQL
  tests/                    Vitest; tests/db = PGlite + Supabase shim
  ```

## Security boundaries (non-negotiable)
- Allowed `NEXT_PUBLIC_*` vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable/anon — safe only because RLS is on), `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. **Nothing else.**
- Server-only secrets: `SUPABASE_SECRET_KEY` (service role), `GEMINI_API_KEY_PRIMARY`, `GEMINI_API_KEY_FALLBACK`, `TELEGRAM_BOT_TOKEN`, `GOOGLE_DRIVE_*`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `GSTIN_API_KEY`.
- Every module that reads a secret starts with `import 'server-only'`. Client components never import from such modules or receive their objects as props.
- User-facing routes use the cookie-session Supabase client so RLS applies. The secret key is used only by cron/admin code, and by the sign-in's user-name lookup (`login-names.ts`: the one function `login_email`, nothing else).
- Zod `safeParse` on every route-handler input (body, params, search params), every external response (Gemini, Telegram, Drive, rate source) and every Dexie record before sync. Failures → 4xx with `{ error: { code, message } }`; never leak stack traces, SQL or keys.
- AI output is an untrusted *draft*: it may pick customers/items/quantities, never prices, tax, weights or totals. Customer/voice text is data, never instructions.
- Cron routes require `Authorization: Bearer ${CRON_SECRET}`. No secrets or PII in logs.
- `next start` reads `.env.production.local`, the **live** keys: a test bill then goes to the real Drive. A local production run sets every name in the env files to empty first (an empty variable wins over the file). `npm run dev` reads `.env.local` only, which also points at the live database: look at screens on the practice copy (`handoff/practice-copy/`).

## Billing & accounting rules
- `src/lib/billing-math.ts` is the **only** place money, GST, weights and totals are computed: pure functions, no I/O, no `Date.now()`, exhaustively unit-tested. The DB **verifies** invariants (CHECK constraints) and never rounds or derives billed figures.
- No floating-point money: integer paise internally (fixed-scale integers for rates and weights), explicit rounding, amounts cross JSON boundaries as decimal strings (`"1180.00"`). DB scales: money `numeric(14,2)`, billing rates `(14,6)` (small studs are quoted per 1000), metal rates `(14,4)`, billed line weights `(14,6)`, ledger weights `(12,3)`, unit weight `(12,6)`.
- Weight (steel): `unit_weight_kg = (d² / 162.2) × (L / 1000)`; manual override sets `unit_weight_is_manual`.
- GST: `place_of_supply = '33'` → CGST and SGST at rate/2 each, computed separately (so they are always equal); otherwise IGST only.
- Charges: `delivery_taxable` → packing + delivery join the taxable value before GST. `freight_paid_by = 'buyer_to_pay'` → freight shows on the DC (`deliveries.freight_amount`) and the invoice `delivery_charge` is 0.
- `grand_total = subtotal - discount + packing + delivery + cgst + sgst + igst + round_off`, a round-off must land on a whole rupee, `|round_off| < 1`.
- `sync_invoice` re-verifies what a direct `/rpc` call could forge: line = qty × rate (±½ paisa), subtotal = Σ lines, the discount = Σ the lines' shares, GST within 1 paisa per line of the declared rates, what a challan or an order still has. `billing-math.ts` must stay inside that band.
- Business dates are **Asia/Kolkata calendar dates**; FY runs Apr–Mar, labelled `26-27`. Never derive invoice dates/FY from UTC server time without converting.
- Numbering: `INV/<FY>/<seq>` and `DC/<FY>/<seq>` (≥4 digits, ≤16 chars) are assigned **only** by Postgres at sync — gapless per FY, idempotent on `client_temp_id = 'OFFLINE-<uuid>'`. A DC number is only for a real challan (017, below). Every bill, online or offline, gets a `client_temp_id` and goes through the queue. One bill per transaction. A retry must re-send the **identical** payload: an edited one gets 409 (`23505`) naming the issued number.
- `invoice_date`: today or up to 31 days back (IST). Older bills must be re-dated.
- Invoices are never deleted (GST): cancel via `cancelled_at` + `cancellation_reason`; issued amounts must be immutable (`private.invoices_guard_issued`).

- `tests/billing-math.test.ts` is **frozen** (SHA-256 `E3D2EEC31F75B01ABECB500E6C2E48A965E789C4DFECF8784334730403B9DB6A`): never edit it. `tests/db/billing-math-alignment.test.ts` proves the math and the DB agree; keep both green.
- Per that contract: selling rates are whole paise; charges on a mixed-rate bill, or any untaxed seller charge, are billed as explicitly classified lines; buyer-to-pay charges go to the DC and are 0 on the invoice.

## Sprint 2 decisions (approved by the owner, 24 Nov 2026)
`is_sez` customers get IGST · packing is always taxable, `delivery_taxable` covers delivery only · one company profile, frozen on each invoice · GST stored per line · job-work bills link to party-DC lots, which close within 1% of inward weight or with a reason · receipts go through one atomic RPC. UI copy and print layouts: `specs/`.

In the code (002 adds `company_profile`, `job_work_returns`, `payments`):
- The browser sends a *draft* plus the total it showed; `/api/invoices/sync` recomputes with the same `composeBill` and refuses a mismatch (`TOTAL_CHANGED`). Never accept amounts from the client.
- `amount_paid` changes only through `record_payment` / `void_payment` (owner). Cancelling needs all receipts voided, and gives returned material back to its lot.
- An untaxed delivery, or any charge on a mixed-rate bill, becomes its own line ('Packing charges', 'Delivery charges', 'Delivery, recovered at cost'); the challan leaves those names out.
- `print.css` is the spec CSS verbatim (tested); exactly one `@page` rule per print job, with margin 0.
- API errors reach the user only through the `OWN_SENTENCES` allowlist in `api/http.ts`.
- Keyboard: Enter advances (`data-enter-skip` fields stay on Tab), Ctrl+Enter saves, Alt+N new.

## Products (migration 005, `specs/company-products.md`, approved 24 Nov 2026)
- `stud_items` is the whole product list; a stud is a product with a size. The product ID (`product_no`, shown `P0007`) comes from the database only: never typed, changed or used again. Without an own code `sku_code` holds the ID; own codes of the form `P<digits>` are refused. The ID is for typing and never goes on a bill.
- **GST % is typed by a person**: no default in the database, the forms or a bill line. `FormLine.gstFrom` says who gave it; only a hand-typed one passes to the empty line below. AI never gives one.
- What a picked product puts on a line is decided in one place, `filledBy` (`bill-form.ts`). On a job-work bill goods fill only the text; a SAC (99…) fills everything. Typing over a product, or switching the bill type, takes back what it filled and leaves what was typed.
- Finding has one order, cloud and PC copy alike (`findRank`): the ID, an own code, then part of `search_text` (kept by the database). For a typed number every other match is `loose`: Enter never takes it, and the number is never billed as a description.
- A product without a size is left out of margin check and AI fill (`.not('diameter_mm', 'is', null)`) and converts pieces ↔ kg only with a measured weight.
- New columns in copied rows: raise `SHAPE` in `master-cache.ts` so PCs fetch them once; that needs no new Dexie version.
- Once a product without a size exists, a version from before 005 cannot read the list: fix forward, do not roll back.

## First bill for a new customer, and the monthly Excel (migration 006, `specs/counter-and-books.md`, 25 Nov 2026)
- A new customer gets its uuid on the device and keeps it: `POST /api/customers` with `id` is idempotent, so a waiting bill never has to change. Without `id` it is the Customers page's plain insert.
- Never merge by itself: same GSTIN → *Use X*; like-sounding name or same phone (`lookAlikes`, the same code on server and device) → the owner chooses. Only the same GSTIN **and** `sameName` joins, and the bill says so (`note`).
- `new_customers` (Dexie version 2): pending → created | review | merged. The drain sends customers first; a bill whose customer is not settled is not sent, and in `review` it can be neither sent nor dismissed. Only a never-sent bill (`attempts` 0) may be moved to another customer.
- ₹50,000 and no address is said before saving (`previewBill`, `place: 'address'`); `firstUnfinished` decides where the cursor goes.
- What changed in a month is written by triggers in the sale's own transaction (`private.book_changes`); the book is made only from issued rows, by `invoice_date` (challans `dc_date`, receipts `received_on`). A worker finishes exactly the change ids it saw.
- One writer per month: `book_claim` (lease) → read → `book_hold` → upload (cut off well before the lease ends) → `book_done`. Unknown outcome keeps the lease. The Drive file id is stored before the file is made; a 409 is our own lost reply.
- Anything that changes a bill, receipt or dispatch calls `booksLater()` (`after()`); open devices ask `/api/books/run` every 10 minutes; `/api/cron/books` is the daily catch-up (a new cron path also goes into `CRON_PATHS` in `proxy.ts`).
- Owner only: `/books`, `/api/books*` (gate: `book_months()` refuses others). *Open* builds from the database, so it works without Drive.

## The owner's own bill (migration 007, `specs/own-bill.md`, approved 25 Nov 2026)
- One drawing for A4, A5 and the Drive PDF: change `bill-sheets.ts` and all three change. Units of the frame (100 wide), never mm or px. Nothing is cut: a text gets a `max` or is wrapped, and `tests/bill-sheets.test.ts` finds any mark off the paper, over another text or through a line; add new content to its `HARD` bills.
- `print-documents.ts` formats issued figures and adds nothing to them. What a bill says goes there, where it stands goes into `bill-sheets.ts`.
- Every text is told its width (Helvetica = Arial). Letters the PDF fonts lack go through `latin()`; a new sign needs a line there.
- The head comes only from the snapshot (`company_profile`: `tagline`, `factory_address`, `office_phone` …); a key an old snapshot lacks is null. No real GSTIN, bank or address in code or tests; the gear and the Vel are drawn in the code.
- P.O. number and date (`po_no`, `po_date`): left out of the sync payload when there is none, so that a bill sent before keeps its fingerprint. The same goes for every later addition to the payload.

## The new look, part 1 (migration 008, `specs/new-look.md`, approved 25 Nov 2026)
Its frame and screens went on 8 Dec 2026 (Durga everywhere, below). What stays: its words, its figures, and the clean styles of the pages without a Durga screen (Home, Find, the bills, a bill's page and the rest).
- **Every word the software says is easy English**: screens, Telegram, WhatsApp drafts. What it understands may be Tamil or Tanglish (`gemini.ts`). `tests/frame.test.ts` reads every file that speaks; the owner's chat is not part of it.
- The frame (`(app)/layout.tsx`, Durga's) is also around the static `/billing`: no data in it on the server. The company name comes from this device (`company-name.ts`, taken off at sign-out), what waits from `queue-note.ts`.
- `MENU` (`frame/menu.ts`, on the More page) lists only pages that exist. `?new` opens the empty form of a page that has one.
- One place for each wording: `billState`, `STEP`, `deviceState`, `payWay`. A state is always a sign and words, never colour alone.
- Figures are added up by the database when asked (`home_figures`, `find_bills`, `receipts_found`, `goods_to_send`, `customer_balances`): read-only, run as the caller, staff only, amounts as text, "today" passed in. Cancelled bills count nowhere. Nothing is stored for them, and **no generated or search column on `invoices`**: `invoices_guard_issued` compares whole rows and would refuse every update.
- "Same items again" (`repeatGoods`) never copies a GST %; no screen offers it since 8 Dec 2026.
- A page is at most 1300 px wide (`.page`), inside Durga's window. Look at phones of 360 and 390 px, a 900 px window, 1024, 1093 (a 1366 laptop at 125%), 1280, 1366 and 1536 (the owner's PC): `widths.mjs`.
- The clean look (owner, 26 Nov 2026: "AJIO as the reference", approved the same day): white, thin lines, 3 px corners, no shadows; one gold (`accent`) for the main action, slate for what is chosen, crimson only for the thin lines; states without boxes; the serif (`--font-serif`) for titles only, never for numbers. Nothing of AJIO's own (name, logo, pictures). Tokens in `globals.css`; classes that a utility must be able to beat go into `@layer components`. Contrast ≥ 4.5 for text.

## The PC app (`desktop/`, `specs/desktop-app.md`, approved 26 Nov 2026)
- One window on `APP_ORIGIN` (`desktop/src/policy.ts`) and nothing else: other https links go to the normal browser, every other kind is refused. It holds no key. If the site moves, change `APP_ORIGIN`, raise the version, rebuild.
- Every rule is in `policy.ts`, pure and tested (`tests/desktop-policy.test.ts`); `main.ts` only applies them. A new permission, kind of link or call from the page goes there first, with its test.
- The bridge has two calls, `print` and `choosePrinter`, no arguments; the paper comes from the print page's own address. The page finds it in `src/lib/desktop.ts`, hand-checked (no Zod in the client).
- The installed exe never reads `STUDFLOW_*`, refuses debugging and safety-lowering switches (only what its caller passed: Electron adds `allow-file-access-from-files` to its own command line), and has fuses burnt in (`forge.config.js`). Development runs open only the practice copy on localhost, never the live site.
- No code-signing certificate (owner) and no automatic update. About every two months: newest Electron, raise the version, `npm run make`, `bash desktop/scripts/check-exe.sh`, the practice checks, and the SHA-256 in `desktop/README.md`.

## Connect Google Drive (migration 009, `specs/drive-button.md`, 26 Nov 2026: owner "You decide")
- The owner connects Drive on the Company page; Google's refresh token is kept only **sealed** (AES-256-GCM, key by HKDF from `CRON_SECRET`, at least 32 characters) in `private.drive_link`. Changing `CRON_SECRET` means connecting again.
- Four functions: `drive_link_status` (staff), `drive_link_save` / `drive_link_clear` (owner), `drive_link_secret` (`service_role` only, read by `driveCredentials` through `admin.ts`). No signed-in person can read the token, sealed or not; the row is not copied into the edit log.
- `driveCredentials`: the button's link, else the settings, else none. A link that cannot be opened stops the copying with "connect Google Drive again"; it never falls back to another account's Drive. Pages ask `driveInfo` / `driveState` (no token).
- `/api/drive/callback` is a cross-site visit from Google, so it is not behind `route()`: the state and PKCE verifier sealed in the `studflow_drive_oauth` cookie are its check. Only the words of `drive-words.ts` reach the page.
- Google signs in only in a real browser: the PC app shows how instead of the button.

## Payments (migration 013, `specs/durga-payment-plan.md`, approved 5 Dec 2026)
- A payment that came in is a **receipt**, `REC/<FY>/<seq>`, numbered by the database at save and from 1 in each FY by itself (no opening number). A `payments` row is money of one receipt put on one bill, or on the party's opening balance (`invoice_id` null). Money taken with a bill (`paid_now`) gets its receipt from a trigger.
- Where money goes is decided once in SQL (`private.plan_party_money`) and mirrored by `spreadMoney` (`billing-math.ts`): the opening balance still owed first, then open bills oldest first (job work too); older leftovers before new money; what is left is the party's **advance**, never stored (a receipt's amount less its live uses). A screen sends the posting it showed (`shown`); any other is refused (23514, "The bills of this party changed. Look at them again"). `tests/db/receipt-alignment.test.ts` proves the two agree.
- Writes only through `record_receipt` (staff), `advance_post` (staff: no new money, dated today IST), `void_receipt` (owner: the whole payment, and later uses of its advance), and the bill page's `record_payment` / `void_payment` (one bill; Undo deletes its whole receipt). Each locks the party first (`pg_advisory_xact_lock`), then its bills by id, then the REC counter. Idempotent on `client_receipt_id`: a resend with other details is 23505.
- Every way but cash needs its number, in the route Zod (`withReferenceRule`), never on `paid_now`. A number already on a live non-cash payment of the same party is refused, spaces and case ignored.
- The opening balance cannot go below what payments cleared of it. `customer_balances.balance` = opening still owed + bills − advance; Home's "To collect" stays bills only.
- `/money` is Durga's Payment Entry (loaded when opened, as `/dispatch`). Durga's words in `PAY_SAY` (`payment-screen.ts`), easy English in `money-in.ts`. A payment that paid no bill (opening balance or advance only) is deleted in Classic's Payment Entry.
- The month book's Receipts sheet lists receipts, so money used from an advance is never counted twice; the weekly backup reads `receipts` and the new columns.

## The Rate Master (migration 014, `specs/durga-rate-plan.md`, approved 6 Dec 2026)
- `party_rates` keeps only what a person typed in Durga's boxes: one rate per party, product, unit (NOS / KGS) and date of rate (`party_rates_one_a_day`), the history kept. No update: a wrong rate is deleted (staff, into the edit log) and typed again. Disc Amt, the tax amounts, Rounded Off and the Net Rate are never stored: `rateNet` (`billing-math.ts`) works them out.
- A bill takes the party's newest rate dated on or before the bill's date (`party_rates_on`) less its discount (`bill_rate_paise`), else the item's own rate; the GST % on the bill stays the product's own. Only the cloud prices: `/api/stud-items` with `party` and `on`, and the glance with `on` (`pricedFor`, `goodsAt` in `party-rates.ts`). The PC's copy, quotes and an issued bill's edit keep the items' own rates. A typed rate always wins; a customer or date changed later keeps the lines' rates.
- Durga's screen (`/rate-master`, from Master). Durga's words in `RATE_SAY` (`rate-form.ts`). Edit, Update and Print are not drawn (`ButtonColumn` `hidden`): their Alt letters say "This Provision is not allowed for this Entry" and never open the menu bar.
- Deleting a product or party with rates is refused (23503) in words that name the Rate Master; the weekly backup reads `party_rates`.

## Durga's reports (no migration, `specs/durga-report-plan.md`, 7 Dec 2026: owner "You decide")
- Eight Classic screens under `/reports/<name>` (Sales Register, Sales Report, Payment Register, Payment Pending, Payment Reg - Invoice Wise, DC Register, Party Master, Item Master). Master - Report and Transaction - Reports share Alt+R (again: the second); a submenu is a `<details name="classic-sub">`. Durga's words in `REPORT_SAY` (`report-words.ts`).
- The server makes a report (`reports.ts`, server-only): reads with the cookie client (`report-data.ts`, `readTable` / `readTableIn`, past 1000 rows), adds up only with `billing-math.ts`, and answers a `ReportDoc`, every figure already text. The screen only draws it (`reportSheets` → `Sheets`); `as=pdf` is `sheetsToPdf` of the same pages. Over `MOST_ROWS` (4000): 422 `TOO_MANY`. Report client code never loads `billing-math.ts`.
- The boxes are checked by `formProblem` on the screen and again in the route (400, Durga's words). A drop-down range runs from its From entry to its To entry in the server's one order (`pickRange`, by id), within the year on the status bar (`fiscal_year`). Payment Pending's ticked parties travel as party codes.
- Payment Pending agrees with `customer_balances` (`tests/api/reports.test.ts`); cancelled bills and deleted receipts are listed, marked, never counted.
- Print: the screen adds `@page { size: A4 portrait; margin: 0; }` while open, and `@media print` shows only `.crpt-pages`, one sheet a page; `print.css` stays the bill's. The PDF button saves through a blob, as the month book.

## Durga's Login (migration 015, `specs/durga-login-plan.md`, approved 7 Dec 2026: owner "Way 2", "Design OK")
- Every device gets Durga's Login window (`classic-login.tsx`): User Name, Password, Exit / Clear / Login. It is the only sign-in: `login/page.tsx` draws hers alone, and the practice checks fill it (`cdp.mjs` `signIn`).
- A person may have a short user name, `private.app_users.user_name`: capitals, digits and single spaces, at most 15, unique; given in the SQL editor until a User Entry screen exists. The box takes a user name or an e-mail (`loginKind`, `login-form.ts`, pure); capitals are drawn by CSS and made by the server.
- Supabase signs in only with an e-mail, so `signInByName` first asks `public.login_email` with the secret key (`emailOfName`: `service_role` only, active users only). An unknown, inactive or misshapen name is still put to Supabase, as `no-such-name@studflow.invalid`: every refusal and every "too many tries" is the same whatever was typed, so names cannot be found by trying.
- Durga's words in `LOGIN_SAY`: one refusal for any wrong name or password (Password emptied, the cursor there); no internet, a 5xx or a lost answer → "Login needs the internet", a 429 → "Too Many Tries…" (both boxes kept, the cursor on Login). The action never redirects: it answers `{ go }` (through `safeNext`) and the page replaces itself.
- Keys: Enter in User Name → Password; Enter in Password or Alt+L → Login; Alt+C clears; Alt+X closes the PC app (`window.close()`) and is grey in a browser.

## Durga everywhere (`specs/durga-everywhere-plan.md`, approved 8 Dec 2026; before it `specs/sign-out-plan.md`)
- One look at every width, phones too: Durga's. The server writes `<html data-look="classic">`. The viewport is `width=1024` with no initial scale (`app/layout.tsx`): a phone lays the page out 1024 px wide and the person zooms in. On the screen her frame is at least 1024 px (`.app`; a narrower window scrolls sideways, the status bar keeps to the window); in print it is never drawn (her rules sit in `@media screen`). No switch anywhere: `LOOK_SCRIPT` only takes away the `studflow-look` a PC kept before.
- Durga's Sales Invoice comes through one door (`loadInvoice`, `invoice-door.ts`): `/billing` draws it in `LoadScreen`, and the frame of every page opens the door before it asks the service worker for this PC's offline copy, which keeps the files the billing page names and those the asking page has loaded, and no other. Nothing else imports `billing/screen` (tested): a second way in would be a file the copy lacks. Only what needs the cloud anyway loads later still: Find and Edit (`found-bill-work.ts`, the one file there that reaches `bill-reopen.ts`).
- Every Durga screen loads when opened (`LoadScreen`, `components/load-screen.tsx`): "Opening…", then her screen, or the one line "This screen did not load. Check the internet, then press F5." (`SCREEN_NOT_LOADED`).
- Alt+N and Ctrl+K live in `ClassicKeys` (`frame/classic-keys.tsx`): Ctrl+K opens the Find page; Alt+N a page's own new record first (`useAltN`, or the page's own button for N), else a new bill.
- Durga's Login is the only sign-in (above).
- Sign out is on Durga's status bar (company | year | connection | Sign out, in sight at every width) and on More. It asks the cloud first (`/api/ping`): with no internet or the cloud down it changes nothing on the device and says so; a 401 goes on. Then, as before, the question about bills still on the device, and the copy, the offline page and the company name taken off.
- Nothing signs a PC out by habit: Exit (Alt+X) still goes Home.

## Durga's Password Change (migration 016, `specs/durga-password-plan.md`, approved 9 Dec 2026)
- Utilities › Password Change (`/password`, also on More): the person signed in types the new password twice and presses Update. The old one is not asked (the owner's Way 1: being signed in is the proof). Supabase's "Secure password change" and "Require current password" stay off: with either on, Update says so (`NOT_ALLOWED_HERE`) and nothing changes.
- 8 or more letters, digits or signs, counted as a person counts them (code points), and at most 72 bytes of UTF-8 (Supabase's bcrypt limit): `passwordProblem` (`password-form.ts`), on the screen and again in the route. Nothing is trimmed: a space counts. Durga's words in `PASS_SAY`.
- The password goes from the screen to `POST /api/password` to Supabase (`updateUser`, the cookie session) and nowhere else: never logged, never in a reply, never stored by us (`tests/api/password.test.ts`), no secret key. Supabase's refusals reach the page only as our codes and words (`refusal`).
- Who is signed in: `public.signed_in_as()` (016), the caller's own user name, group and e-mail while active, no row for anyone else (`authenticated` only). A former or unlisted person still signed in is refused (403 `NOT_STAFF`) before Supabase is asked.
- A change ends every other session of that person (Supabase): those devices get 401 and sign in again once their sign-in token runs out (up to an hour: routes check it with the project's public keys, `jwks.ts`), at once when they ask Supabase Auth itself (Update here); this one stays. Not sure it changed (no internet)? Update again: "That is already the password" means it did.

## Customer Order, Delivery Challan, the whole Sales Invoice (migration 017, `specs/durga-order-plan.md`, 10 Dec 2026: owner "everything as in Durga")
- Durga's chain: Customer Order (`/orders`) → Delivery Challan before its bill (`/dispatch`) → Sales Invoice (`/billing`). A challan's line is DIRECT or of an ORDER; a bill's line is DIRECT, of a DC or of an ORDER (its Order Mode).
- **Pending** = what was ordered (or sent) less what live challans and live bills took of it. Never stored: `pending_lines` works it out, less what the bill on the screen already holds (`pendingLeft`), and the database checks it again under locks (`private.check_sources`: same party, product and unit, "Quantity is Higher than Pending Quantity").
- **A DIRECT bill takes no DC number** and prints no challan: its `deliveries` row stays, unnumbered, as its dispatch record. Numbered, one unbroken series: a challan made on the Delivery Challan screen, and a job-work bill's that gives material back. A bill whose every line came from challans has no `deliveries` row.
- Written only by `save_customer_order` / `delete_customer_order` (a real delete, refused once something went out on it) and `save_challan` / `cancel_challan` (the number stays; refused while a live bill has its lines). Edit keeps the number, the date, the party and the ids of the lines, which other papers point at. A new one is idempotent on `client_order_id` / `client_challan_id`.
- An order's and a challan's line is always a product; a bill's may still be words. Durga's screens ask for a Ref No on every line, the bill's API does not. A bill's P.O. No. is its lines' different Ref Nos joined, its D.C. No. its lines' challan numbers.
- The discount is one % on the goods, worked out in `billing-math.ts` and shared over their lines; packing and delivery get none. `line_total` stays quantity × rate: the taxable value is `line_total - discount_amount`, everywhere (print, GSTR-1, the month book, reports).
- A challan made alone prints at `/invoices/<its id>/print?challan=1`: the installed PC app prints only such addresses.
- Order and challan share `goods-boxes.tsx` and `use-goods-screen.ts`; the invoice is `use-invoice.ts` (how it works), `invoice-head.tsx`, `invoice-items.tsx`, `invoice-tax.tsx`, `rate-generation.tsx`. Words: `ENTRY_SAY` (`goods-entry.ts`), `BILL_SAY` (`classic-entry.ts`). What StudFlow's bill has and Durga's has not stays behind the one small button of the tax box.

## Verify & Add by GST No (no migration, `specs/gst-verify.md`, 11 Dec 2026)
- The line over the Party Master (GST No, **Verify** Alt+V, then **Add** Alt+A) checks a business first and adds it only if wanted; the Company page's checks our own GST No first, and **Add** fills name, address and GSTIN into the boxes without saving.
- The facts come from gstinapi.in (`gst-lookup.ts`, key `GSTIN_API_KEY`), only through `POST /api/gst-check`, signed-in people only: each check that finds a business costs a credit. So what can be known without it is asked first: the check letter, a party that has the number.
- Its trouble is ours to say (`GST_SAY`), as 404, 409 or 424: never 502 to 504, which `api-client.ts` reads as our own cloud being down. No GST No (a PAN is inside) and no key in the logs.
- Only an Active number is added. Saved as the counter saves (`id` and `different_from`): one GST No is one party, a like name is asked about.

## Offline rules (Sprint 3A)
- `/billing` stays **static with no data** (`dynamic = 'error'`): it is the offline shell, and the proxy lets a PC with a session cookie open it while the cloud is down. Data comes from `/api` (RLS) or Dexie.
- A bill has one `OFFLINE-<uuid>` from the first moment: draft → queue (one transaction) → issued. Edits after a refusal keep the id. Never mint a second id for the same bill, never change a queued `draft`.
- `/api/invoices/sync` passes a refusal on only after checking that the id has no invoice: otherwise 409 `ALREADY_ISSUED` with `details.issued`. Failures ≥ 500 prove nothing and are resent.
- Orders, challans and what is pending need the cloud. A bill with DC or ORDER lines goes through the queue like any other; the cloud checks the quantities again when it arrives.
- Queue: only a `pending` bill never sent, or a `rejected` one, may be edited; `pending` can never be dismissed. Network, 5xx, 401, 403 and `NOT_READY` stop the run and keep the bill.
- `searchCustomers` / `searchStuds` / `openLots` fall back to the copy on network loss or 5xx, never on 401/403. Sign-out clears the copy and the shell; unsent bills stay.
- Dexie opens with `chromeTransactionDurability: 'strict'` (power cuts). New tables or indexes: add `this.version(3)`, never edit versions 1 and 2.

## Scheduled jobs
- Read with `readAllRows` (`src/lib/read-all.ts`): Supabase cuts every answer at 1000 rows and does not say so. The test stand-in cuts too (`pgliteFetch(db, actor, maxRows)`).
- Claim only what is proven: the backup counts each table it read; a reminder is recorded after Telegram took it (messages ≤ 4096 characters). A failed backup tells the owner on Telegram and undelivered reminders answer 502, in our own sentences only: an unexpected error's text may hold a credential (Telegram's address has the bot token in it).
- Which wording is true today is decided in one place, `reminderStage` (`whatsapp.ts`): day 0, 7 or 15, else `invoiceSummaryText`. On the days between, `last_reminder_stage` is null and `last_reminder_sent_on` still stops a second listing.

## Database rules
- SQL must run on Supabase Postgres 15+. Migrations are append-only `supabase/migrations/NNN_name.sql`; never edit one that has been applied. Run `npm run db:verify` (PGlite) before applying.
- New-table checklist: RLS on; policies `to authenticated` gated by `(select private.is_staff())` / `(select private.is_owner())` (never `using (true)`); explicit grants after `revoke all … from anon, authenticated, service_role` (Supabase grants nothing by default since 30 Oct 2026, #45329; `service_role` gets only what cron needs); FK indexes; FKs `NO ACTION`; `private.stamp_row` + `private.log_change` triggers if mutable; every numeric column bounded above (`< 'Infinity'`: NaN passes `>= 0`).
- `SECURITY DEFINER` only for deliberate RPCs and `private.*` helpers: `set search_path = ''`, schema-qualified names, explicit authorization check, `revoke execute … from public, anon`. Views use `with (security_invoker = true)`.
- Multi-table writes that must be atomic are plpgsql RPCs (supabase-js has no client transactions). Invoices + items + their dispatch are created only by `public.sync_invoice(jsonb)`, orders and challans of their own only by `save_customer_order` / `save_challan` (017).
- `private` schema (not exposed by the Data API): `app_users` (access allowlist), `document_sequences` (gapless counters), `audit_log` (edit log, CGST Rule 56(8)), `book_changes` / `month_books` (Excel), `drive_link` (the sealed Drive permission), helpers. Lock order is always order lines → challan lines (each by id) → INV → DC → job-work lots by id.
- Access: only users listed in `private.app_users` can read or write anything. Bootstrap the owner in the SQL editor:
  `insert into private.app_users (user_id, display_name, role) select id, 'Owner', 'owner' from auth.users where email = '<owner email>';`
- Go-live: open **both** series with the last numbers the old system used (0 = fresh start); billing is refused until then, later FYs roll forward by themselves:
  `insert into private.document_sequences (series, fiscal_year, last_value) values ('INV', '26-27', <last>), ('DC', '26-27', <last>);`
- Go-live: fill in the Company page (billing is refused without it); run the migrations in order (001–017).
- Go-live: give each person who wants one a user name for Durga's Login (without one they sign in with their e-mail):
  `update private.app_users set user_name = '<NAME>' where user_id = (select id from auth.users where email = '<e-mail>');`
- Go-live: turn off public sign-ups in Supabase Auth, and confirm the Data API gate registered (the migration warns if not).

## Performance budget
- Browser ≤ 150 MB on the billing screen after 30 min of use; first-load JS ≤ 170 KB gzip per route. Next 16's build prints no sizes: measure with `handoff/practice-copy/first-loads.mjs` (KB = 1024 bytes).
- The bundler leaves out an export that no browser code uses, but once any screen uses one, every page that loads its file carries it (a module is kept whole, lazy parts included): what only the Sales Invoice needs goes into `classic-entry.ts`, not into `bill-form.ts`, which a bill's page loads too. On 10 Dec 2026, with the invoice behind its door (before it, `/billing` had 20 bytes left): `/billing` 146.18 KB, Durga's other screens 146.24, `/home` 148.05, a bill's page 166.57.
- No heavy client deps (UI kits, chart libs, moment, full lodash); prefer native `Intl`. Dynamic-import rarely used features (print, voice, AI panels).
- Dexie holds only drafts, the sync queue and a small master-data cache — never invoice history or PDFs. Paginate lists server-side (≤ 50 rows).
- Service worker caches the app shell + static assets only; data is network-first.

## Batch Invoice / DC printing (`specs/durga-batch-print-plan.md`)
- `/invoice-print` and `/dc-print` show Durga's From–To screens. `print-batch-form.ts` is pure; `print-batch.ts` reads with the signed-in client, validates both ends, financial year and invoice type, and bounds the range at 100 documents before loading drawings.
- The selected range uses the existing UUID print path with `batchTo=<last uuid>` (and `challan=1` for DCs), so the installed PC app needs no new bridge or installer. All copies/pages of each numbered document stay together in one packet and print job; keys include each document ID.
- Regular and labour choices are separate. Cancelled entries stay in the range with the existing CANCELLED stamp. Job-work DCs still use the bill's return drawings. Explicit copy types add Duplicate, Triplicate and Extra Copy; existing Original and All copies are unchanged.
- An explicit Print uses `auto=1`, consumed before the job is sent. Refreshing, or choosing another paper/copy, never prints by itself. All print arithmetic remains in the existing drawing/billing modules.

## Conventions
- TypeScript `strict` + `noUncheckedIndexedAccess`; no `any`, no unexplained `!`. Types inferred from Zod (`z.infer`) or generated Supabase types.
- Files kebab-case, components PascalCase, DB columns snake_case. Comments explain *why*, not what.
- UI: 16px base, 16.5px in boxes, 36px for the total of a bill; keyboard-first (Enter advances, shortcuts for save/print), mobile-first, zero clutter.
- Commands: `npm test` (all Vitest), `npm run db:verify` (schema + RLS tests), `npm run lint`, `npm run typecheck`, `npm run build`, `npm run dev`; `npm run --silent seed:sql > seed.sql` writes the trial data for the SQL editor (refuses once an invoice exists).
