# Durga everywhere, the new look gone: design and build plan

Status: **design approved by the owner on 8 Dec 2026 ("Design OK"); build plan approved the same day ("Ok, continue"); built and checked on the practice copy on 8 Dec 2026, committed as `f0a4b78` the same day, pushed and deployed live on 9 Dec 2026** (`dpl_HvyPAeJp…`; Progress, at the end).

The owner decided on 8 Dec 2026, after "Durga only on PC" was built (commit `2823559`):

- "remove the new look";
- asked what that means: **"Durga on every PC size"** and **"Durga on phones too"**. They did not pick "make the other PC pages Durga-like": a page with no Durga screen keeps what it shows today, inside Durga's frame;
- after the picture `phone-ways.png`: **"Way A"**, the whole Durga screen on the phone, small, and pinch to zoom.

## Why

Today two looks live side by side: Durga's from 1024 px, the new (white) look below it, on phones, tablets and narrow windows. The owner wants one look, Durga's, everywhere. One look also means one set of screens to keep right, check and explain.

On the owner's PC this step changes nothing they can see. Since 2 to 8 Dec every PC screen is already Durga's, so everything the new look had and Durga has not is already gone there (list below). This step makes phones, tablets and narrow windows the same as the PC.

## Goals

- **Every device shows Durga's look**: Durga's menu bar on top, the status bar (company | year | connection | Sign out) at the bottom, and Durga's screen wherever one exists (Invoice, Party, Item, Rate Master, DC, Payment Entry, the eight reports, Login).
- **A phone or tablet** lays every page out 1024 px wide and shows all of it, small; pinch to zoom in (Way A, `phone-pages.png`).
- **A PC window narrower than 1024 px** keeps the page 1024 px wide; the window scrolls sideways.
- **A page with no Durga screen** (Home, Bills and a bill's page, Customer Order, Purchase Entry, Job Work, Metal Rates, Company, GSTR-1, Excel Books, Find, More) shows what it shows on a PC today, inside Durga's frame.
- **Billing never stops**: with no internet, the billing page opens from the device's copy with Durga's Sales Invoice, and bills wait on the device as today.
- `/billing` stays within 170 KB of first-load JS.

Not goals: redrawing the pages with no Durga screen; changes to Durga's screens beyond what the budget needs; the PC app (it shows Durga's look already).

Must not happen: a device that cannot bill while the internet is down. Today, when Durga's Sales Invoice has not been loaded on a device before an outage, the new look's bill screen opens instead. Once the new look is gone, nothing would open. So Durga's Sales Invoice must become part of the billing page itself.

## What goes

1. **The new look's frame**: the white top bar (logo, find box, "+", New bill), its menu row, the phone's top bar and bottom bar (Home, Bills, +, Customers, More), and the "Make something new" panel. Durga's menus reach every page already.
2. **The new look's version of each Durga screen**: the white bill screen, the Customers list, Send goods, Money received, the Products page, the notes "… is on the PC" on Rate Master and the reports, and the white sign-in page.
3. **The code that picks a look**: the width rule (`classicNow`, `onLookChange`, `CLASSIC_FROM_PX`), the classes `look-new-only` / `look-classic-only`, and the "if Durga's screen cannot load, the new look opens" fallbacks.
4. **The server reads only the new look used**: the Customers list's balances, Money received's list, Send goods' list and the Products list. Durga's screens fetch their own data.

**What phones lose** (each already gone on the PC since its Durga screen came):

- the customer's last bill, old balance and "Same items again" on the bill screen (since 2 Dec);
- the note "Here is the bill you did not finish": the bill still comes back, without the note (since 2 Dec);
- the Customers list with who owes most (since 5 Dec): Reports → Payment Pending has it;
- the list of money received (since 6 Dec): Reports → Payment Register has it;
- the pieces ↔ kg calculator of the Products page (since 6 Dec);
- the find box on top (since 2 Dec): the Find page has its own (Utilities → Find, Alt+U then F).

Two keys keep working, as on a PC today, where they come from the hidden find box:

- Alt+N: a screen's own New first, else a new bill;
- Ctrl+K: the Find page.

## Approaches

**On a phone** (the owner chose, from `phone-ways.png`):

- **Way A, chosen**: the page laid out 1024 px wide and shown whole. Like the PC; small, so pinch to zoom. A tap in a box zooms in to it, as Chrome on a phone does.
- Way B: Durga at real size. Readable, but only the left part shows (Save and Exit are off the screen) and the page moves sideways.

**A PC window narrower than 1024 px** (my call):

- **The page stays 1024 px; the window scrolls sideways, chosen.** Durga's screens were made and checked from 1024 px; this keeps them exactly as checked. It happens only in a small window or at a big browser zoom (150 % on a 1366 screen).
- Squeezing Durga's screens narrower: their fixed columns would overlap, and every screen would need checking at every width.
- Zooming the whole page down to fit: the pages with no Durga screen would still lay out for the narrow window, so the frame and the page would disagree.

**The billing page with no internet** (my call):

- **Durga's Sales Invoice built into the billing page, chosen.** The offline copy keeps every file the billing page names, so it always has Durga's screen. It costs 2.4 KB over the budget, which this step finds (below).
- Keep loading it separately and teach the offline copy to keep it: that changes the service worker, the part that keeps billing alive in an outage, and today it removes such files whenever another page refreshes the copy. Riskier for no gain the owner sees.

## The design

**One look, every width:**

- `<html data-look="classic">` stays, so Durga's many CSS rules stay as they are; the width gates around them (`@media screen and (min-width: 64rem)`) go.
- The frame (Durga's bar, the offline bar, the page, the status bar) is at least 1024 px wide.
- The viewport is 1024 px wide: `<meta name="viewport" content="width=1024">`, with **no** `initial-scale`, so a phone fits the whole width on its screen. A PC browser ignores this line.
- `device-look.ts` keeps only the little script that clears the choice a device stored before 8 Dec.

**Durga's Sales Invoice is part of the billing page:** the page names it itself, so the offline copy always has it.

**The other Durga screens** still load just after their page, as on a PC today. Their pages need the cloud anyway, and their budgets stay as they are.

- If one cannot load, its page says so in one line: "This screen did not load. Check the internet, then press F5."
- Today the new look opens in that case.

**Durga's keys** work at every width; Alt+N and Ctrl+K move into them.

**Sign-in:** only Durga's Login. Its User Name box already takes an e-mail too.

**The /billing budget.** Measured on the practice copy on 8 Dec: Durga's Sales Invoice inside the billing page, with the new look's bill screen and frame taken out, is **172.42 KB**, 2.42 KB over 170. The room comes from:

- Sign out's icon: only More shows it, but every page carries the whole icon set for it (0.94 KB). The server draws it for More instead.
- What the bill screen still keeps for the new look: the last-bill and old-balance fetch, "Same items again", the unfinished-bill note, and the new look's "more details" switch. The fetch runs today on every customer picked, for nothing. The new look's frame code goes too.
- Finding and editing an issued bill (Find, the bill list) loads when it is first used. It needs the cloud anyway, so nothing that works offline moves.

If that is still not enough, I stop and come back to you before going on.

**Records:**

- `CLAUDE.md`:
  - "The new look, part 1" and "The clean look" say what remains: the clean styles of the pages with no Durga screen;
  - "Durga only on the PC" becomes "Durga everywhere";
  - the layout list, the widths to look at and the budget lines change with them.
- `specs/new-look.md` and `specs/durga-look.md`: a status line each.
- `specs/sign-out-plan.md`: its stale "nothing is built yet" becomes "built, committed `2823559`".

## Constraints

- **The offline billing page:** Dexie, the queue and the service worker stay as they are; only what the billing page names changes.
- **The budget:** `/billing` ≤ 170 KB.
- **Words and styles:**
  - Easy English stays the rule for the pages with no Durga screen; Durga's words stay Durga's.
  - Contrast stays at least 4.5.
  - CSS classes stay in `@layer components`.
- **Migrations:** no migration, and no change to the database or the API.

## How we know it works

**Tests (Vitest):**

- the viewport is 1024 px wide with no initial scale;
- no file asks which look shows, and none uses `look-new-only`;
- Durga's frame rules are not behind a width gate;
- the frame holds Durga's parts only;
- Alt+N goes to a new bill when the screen has no New, and Ctrl+K to the Find page;
- the billing page imports Durga's Sales Invoice directly.

**The practice walks:**

- **Signing in:** `signIn` fills Durga's Login. Every walk uses it.
- **`outage.mjs`:**
  - the cloud goes down after a person last opened Home, not the billing page;
  - the billing page then opens from the copy with Durga's Sales Invoice;
  - a bill is kept on the device and goes out when the cloud is back.
  - This is the case that only the new look's screen saved before.
- **`walk.mjs`** keeps what no Durga walk covers, inside Durga's frame:
  - money on a bill's page and its Undo;
  - the cancel rule;
  - Find by P.O. number and by bill number;
  - Home for staff;
  - a broken address.
- **`widths.mjs`:**
  - every page at the PC widths 1024 to 1536 (the owner's PC included);
  - a window at 900 px: 1024 px of page, scrolled sideways, nothing cut;
  - phones of 360 and 390 px in mobile emulation: the page laid out 1024 px wide;
  - nothing over its box.
- **The other walks:** every Durga walk loses its "below 1024 px, the new look" checks.

**Every check**, as always:

- `npm test`, `db:verify`, lint, typecheck and build;
- `first-loads.mjs`: `/billing` within 170 KB;
- `print-check`, `drive-check` and `desktop-check`.

**After the deploy, on the owner's phone:** open the live link, sign in with the User Name, open an invoice and pinch to zoom. An emulator is not a phone.

## Left to the builder

- names of classes, functions and tests;
- how the find-and-edit part is split off;
- the order of the tasks.

# Build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Here the owner's rule decides: solo, inline (executing-plans); no subagents, reviewers or mutation testing.

**Goal:** Durga's look on every device. Her frame and screens show at every width. A phone lays the page out 1024 px wide and shows all of it. Billing works offline with Durga's Sales Invoice inside the billing page. `/billing` stays within 170 KB.

**Architecture:**
- The width gates go. Durga's rules under `html[data-look='classic']` apply on every screen. They stay inside `@media screen`, so paper never gets them.
- On screen the frame is at least 1024 px wide, and the viewport meta lays a phone out 1024 px wide.
- Each page with two looks keeps only Durga's screen. The billing page imports hers directly, so the offline copy (every file the billing page names) always holds it. The other screens load just after their page, in the browser only, inside `LoadScreen`.
- These go: the new look's frame, its screens, its sign-in form, the reads made for them, and `device-look.ts`'s width rule.
- Alt+N and Ctrl+K move into `ClassicKeys`.

**Tech Stack:** Next.js 16.4.6 (App Router, server components, the `viewport` export), React 19, Tailwind 4 in `@layer components`, Vitest 5 (node: `renderToStaticMarkup` and reading source files), the practice copy in Edge (`build-practice.sh`, `fresh.mjs`, `cdp.mjs`).

**Spec:** the design above.

**Baseline on `2823559`:** `npm test` passes 1861 of 1863. The 2 that fail are the known grant tests of `tests/db/products.test.ts` (011, left to the owner).

## Global constraints

- **One look.** Durga's look shows at every width. `<html lang="en-IN" data-look="classic">` comes from the server, and no file asks which look shows.
- **The viewport.** The served tag is exactly `<meta name="viewport" content="width=1024"/>`. Next adds `initial-scale=1` by default; an own `initialScale: undefined` takes it away, because Next writes only the keys that are not null.
- **The frame on screen.** The menu bar, offline bar and page are at least 1024 px wide, and a narrower PC window scrolls sideways. The status bar stays fixed to the window's own width, so Sign out is always in sight. Durga's frame rules stay inside `@media screen`, so nothing of the frame prints.
- **A screen that cannot load.** It says one line: `This screen did not load. Check the internet, then press F5.`
- **The billing page.** `/billing` stays static with no data (`dynamic = 'error'`). Its first-load JS stays within 170 KB, measured by `first-loads.mjs` (KB = 1024 bytes).
- **Offline parts.** Dexie, the queue and `public/sw.js` do not change.
- **No data changes.** No migration, and no change to the database or to a route handler.
- **Words and styles.** Easy English on the pages with no Durga screen; Durga's own words on hers. Contrast at least 4.5. CSS classes in `@layer components`.
- **Owner's rules.**
  - No real names, e-mails, GSTIN, bank details or phone numbers in code or tests.
  - Migrations 001 to 015 and `tests/billing-math.test.ts` stay untouched.
  - Never run `npm run dev` or `next start` in the project folder; use the practice copy only.
  - No commit, push or deploy without the owner's yes.

## Review focus

1. **A phone's text autosizing.** Chrome on a phone may enlarge text on a page wider than the phone. Expected: Durga's text keeps its PC size in the 1024 px layout. Tailwind's preflight already sets `-webkit-text-size-adjust: 100%` on `<html>`, which should stop it; if the menu bar still grows, add `text-size-adjust: 100%` beside it. Test: Task 6, `widths.mjs`.
2. **A browser whose default text size is not 16 px** (Large = 20 px). Expected: Durga's frame and screens still show, because no rem width decides it any more. Test: Task 6, `widths.mjs`.
3. **Alt+N on a page with its own New** (Durga's button column, or Customer Order's `useAltN`). Expected: only its own New opens, never a new bill as well. Test: Task 6, `classic-check.mjs`.
4. **A PC window under 1024 px** (a 1366 laptop at 150 %, or a window snapped to half the screen). Expected: the page stays 1024 px wide and scrolls sideways, nothing is cut, and Sign out stays in sight. Test: Task 6, `widths.mjs` and `classic-check.mjs`.
5. **Printing a bill or a report.** Expected: no menu bar, no status bar and no 1024 px minimum on paper. Test: Task 1, the CSS test; Task 7, `print-check.mjs`.

## Tasks

Every task ends with `task-done` running `npm run typecheck && npx vitest run --exclude tests/db/products.test.ts`. That file holds the 2 known 011 failures; Task 7 runs the whole suite.

### Task 1: Durga's frame at every width, with its keys

**Files:**
- Modify: `src/app/(app)/layout.tsx`. Its `<div className="app">` keeps only `ClassicBar`, `OfflineBar`, `<main className="page">`, `ClassicStatus` and `ClassicKeys`, and its comment says there is one look.
- Delete: `src/components/frame/nav-link.tsx` and `src/components/frame/make-menu.tsx`. In `src/components/frame/menu.ts`, `MAKE` goes; `MENU` stays for More.
- Modify: `src/lib/classic-keys.ts`, `src/components/frame/classic-keys.tsx`, `src/components/frame/find-box.tsx`, `src/app/layout.tsx`, `src/app/globals.css`.
- Test: `tests/frame.test.ts`, `tests/classic.test.ts`.

**Interfaces:**
- **`appKey(event: KeyLike): '/billing' | '/find' | null`**, in `src/lib/classic-keys.ts`:
  - `'/billing'` when `altLetter(event)` is `'n'`;
  - `'/find'` for Ctrl+K or ⌘+K without Alt, read from `event.code === 'KeyK'` so a Tamil keyboard layout works too;
  - null for anything else.
- **`ClassicKeys`** works at every width (no `classicNow`):
  - Ctrl+K: `preventDefault`, then `router.push('/find')`.
  - Alt+N, when neither a `main [data-alt="n"]` button nor a bar entry claims it: after the other listeners have run (`setTimeout`), `router.push('/billing')`, unless `event.defaultPrevented`, which means a page's own New came first. This is what the find box does today.
- **`FindBox({ className }: { className?: string })`** becomes a server component: the form, its box and its sign. The `keys` prop and the `Ctrl K` hint go.
- **The viewport:** `export const viewport: Viewport = { width: 1024, initialScale: undefined, themeColor: '#ffffff' }`.

- [ ] **Step 1: Write the failing tests.**
  - **`tests/frame.test.ts`**, block "the frame". A new first test replaces the old one: `is Durga's for everybody: her bar and status bar, no data, no page marked open`.
    - The frame's HTML holds `<p>the page</p>`, `class="classic-bar"`, `class="classic-status"` and `<main class="page">`.
    - Its text, with the tags taken out, holds `StudFlow` and the label of every top `CLASSIC_MENU` entry.
    - It has no `aria-current` and no `popovertarget`.
    - It has none of `class="head"`, `class="top-nav"`, `class="phone-top"`, `class="phone-bar"` or `id="make-menu"`.
    - Nothing in it matches `/₹|GSTIN\s*:|@/`.
    - `MAKE` leaves the imports, and the Sign out test loses its `top-nav` lines.
  - **`tests/classic.test.ts`**, block "the look of this device":
    - `lays every device out 1024 px wide, whole`: `viewport` from `@/app/layout` `toStrictEqual({ width: 1024, initialScale: undefined, themeColor: '#ffffff' })`.
    - `draws Durga's frame on every screen and never on paper` (review focus 5): `globals.css` has no `min-width: 64rem`. The last `@media` before `html[data-look='classic'] .classic-bar`, and the last before `html[data-look='classic'] .app`, is `@media screen {`.
  - **`tests/classic.test.ts`**, block "the keys of the menu bar": `takes Alt+N to a new bill and Ctrl+K to the Find page, and nothing else`.
    - Alt+N gives `'/billing'`.
    - Ctrl+K and ⌘+K give `'/find'`.
    - Ctrl+Alt+K (AltGr), Alt+Shift+N, Ctrl+N, a plain N and a plain K give null.
- [ ] **Step 2: Run** `npx vitest run tests/frame.test.ts tests/classic.test.ts`. Expected: FAIL, because the new look's bars are in the frame, the viewport is `device-width`, and `appKey` is not defined.
- [ ] **Step 3: Write it,** as under Interfaces. The CSS changes:
  - Each `@media screen and (min-width: 64rem)` becomes `@media screen`: the frame's block, and those of `.cpay`, `.citem`, `.crate` and `.crpt`.
  - Inside the frame's block, add `html[data-look='classic'] .app { min-width: 1024px; }`. Its `.head, .top-nav` rule goes.
  - `.page` becomes `mx-auto min-w-0 max-w-[1300px] px-7 pt-6 pb-14 print:p-0`: its PC spacing at every width, and no room kept for the phone bar.
  - The new look's frame rules go: `.head`, `.head-in`, `.top-nav*`, `.top-group`, `.top-link`, `.phone-top*`, `.phone-bar`, `.phone-link*`, `.phone-plus*`, `.make`, `.round`, `.mark-tile`, `.sheet-menu*` and `.app:has([data-alt-n]) .make .kbd`. Each goes only when no file under `src/` still names its class.
  - `.look-new-only` and `.look-classic-only` stay until Task 4.
- [ ] **Step 4: Run** `npx vitest run tests/frame.test.ts tests/classic.test.ts`, `npm run typecheck` and `npm run lint`. Expected: PASS, no errors.

### Task 2: The billing page is Durga's Sales Invoice, and the outage walk proves it

**Files:**
- Create: `src/app/(app)/billing/bill-parts.tsx`. It holds `AddressBox`, `addLabel`, `Lots` and the helpers only they use, moved unchanged from `screen.tsx`.
- Modify: `screen.tsx`. It keeps `BillingScreen` and `BillSession`; `BillEditor`, `Step` and the rest of the new look's screen go.
- Modify: `classic-invoice.tsx`, `use-bill-editor.ts`.
- Modify: `src/components/sign-out.tsx`, `src/components/frame/classic-status.tsx`, `src/app/(app)/more/page.tsx`, and `src/app/globals.css` (`.cs-out svg` goes).
- Modify: `handoff/practice-copy/outage.mjs`, `handoff/practice-copy/cdp.mjs`.
- Test: `tests/durga-screens.test.ts` (new), `tests/frame.test.ts`.

**Interfaces:**
- **`BillSession`** draws `<ClassicInvoice s={s} onReopen={onReopen} />`, from `import ClassicInvoice from './classic-invoice'`.
- **`classic-invoice.tsx`** takes `AddressBox`, `addLabel` and `Lots` from `./bill-parts`. It imports nothing from `./screen`, so there is no import cycle. Where it read `s.showMore`, it reads `f.hasDispatchDetails(s.form)`.
- **`useBillEditor`** loses the new look's parts:
  - `restored` and `setRestored` (the unfinished-bill note);
  - `moreOpen`, `setMoreOpen` and `showMore`;
  - `glance` and `sameAgain`, with the `seen` state and the fetch of `/api/customers/<id>/glance`.
  - Everything else it returns stays. `f.repeatGoods` and the glance route also stay (no API change); no screen calls them any more.
- **`SignOut({ className, children }: { className?: string; children: ReactNode })`** no longer imports `Icon`. The status bar passes `Sign out`. More passes `<Icon name="out" />Sign out`, drawn by the server.
- **`page.offline(on: boolean)`**, in `cdp.mjs`, sets `Network.emulateNetworkConditions` (offline, latency 0, throughputs -1). It does this on the page and on every `service_worker` target that `/json/list` shows on the same port, each through its own socket. If the probe in Step 1 still loads with that set, the worker's socket uses `Fetch.enable` instead and fails every request with `InternetDisconnected`.

- [ ] **Step 1: Write the walk** (`outage.mjs`).
  - **How it runs.** At 1366 × 768, with no `size(1000…)`. It reads `.net` in the status bar instead of the top row. It types Durga's invoice the way `classic-invoice-check.mjs` types one.
  - **Before the outage.** Sign in and open `/billing`, then wait 6 s for the copy and the customers. Open `/home` online and wait 6 s: the last page before the outage refreshes the copy.
  - **The cloud goes down.** After `local('down')`, `/home` says the cloud is silent and shows the way to billing, as today.
  - **The internet goes too.** After `page.offline(true)`:
    - `the worker has no network either`: in the page, a fetch of `/_next/static/offline-probe.js` must fail. If the worker could still reach the server, this check fails, so the next line can never pass with the network still up.
    - `/billing` opens: `Durga's Sales Invoice opens from this PC's copy` (`.cinv` within 15 s).
  - **A bill on this PC.** Pick Annai Tools from this PC, add one line of 300, and save. Checks: `saved on this device`, and the status bar says `1 bill kept here`. Picture: `outage-1-saved`.
  - **Back online.** After `page.offline(false)` and `local('up')`: `it goes by itself and gets its number` (`INV/26-27/\d{4}`), and `the status bar is quiet again` (`Online · all saved`).
- [ ] **Step 2: Run it red.**
  - Build first: `bash handoff/practice-copy/build-practice.sh .` (the `.next` folder still holds the design's spike).
  - Then run: `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/outage.mjs`.
  - Expected: WRONG at `Durga's Sales Invoice opens from this PC's copy` and at the lines after it. Home's refresh took her file out of the copy, so the new look's screen opens.
- [ ] **Step 3: Write the failing tests.**
  - **`tests/durga-screens.test.ts`**, block "the billing page":
    - `carries Durga's Sales Invoice itself, so the offline copy keeps it`: `billing/screen.tsx` contains `import ClassicInvoice from './classic-invoice'` and none of `lazy(`, `@/lib/device-look`, `LoadOrElse` or `BillEditor`. `classic-invoice.tsx` imports nothing from `./screen`.
    - `keeps nothing that only the new look used`: `use-bill-editor.ts` has none of `glance`, `sameAgain`, `setRestored` or `setMoreOpen`.
  - **`tests/frame.test.ts`**: `Sign out brings no icons into the pages`. `sign-out.tsx` does not import `./icon`, and the status bar's `<button class="cs-out" type="submit">` holds no `<svg`.
- [ ] **Step 4: Run** `npx vitest run tests/durga-screens.test.ts tests/frame.test.ts`. Expected: FAIL, because of the lazy import and the icon.
- [ ] **Step 5: Write it,** as under Interfaces.
- [ ] **Step 6: Run** `npx vitest run tests/durga-screens.test.ts tests/frame.test.ts tests/first-load.test.ts`, `npm run typecheck` and `npm run lint`. Expected: PASS. `first-load.test.ts` must find no Zod in Durga's invoice either; if a Zod value shows up there, take it as a type only.
- [ ] **Step 7: Build and walk again** with `outage.mjs`. Expected: `ALL GOOD`. Then run `first-loads.mjs` and write the `/billing` figure in the ledger. Task 5 is the budget gate.

### Task 3: Every other Durga screen alone

**Files:**
- Create: `src/components/load-screen.tsx`.
- Modify, in `src/app/(app)/`: `customers/{page,view}.tsx`, `dispatch/{page,view}.tsx`, `money/{page,view}.tsx`, `stud-master/{page,view}.tsx`, `rate-master/{page,view}.tsx`, and `reports/view.tsx` with its eight `*/page.tsx`.
- Modify: `src/components/load-or-else.tsx` (its comment only).
- Delete:
  - `src/app/(app)/dispatch/goods-list.tsx` and `src/app/(app)/money/take-money.tsx`;
  - in `customers/view.tsx`, the new look's list (`NewLookCustomers`, `Balance`);
  - in `stud-master/view.tsx`, the Products page (`ProductsView` and its helpers).
- Test: `tests/durga-screens.test.ts`.

**Interfaces:**
- **`SCREEN_NOT_LOADED`** = `'This screen did not load. Check the internet, then press F5.'`
- **`screenNotLoaded`** = `<p className="csay" role="alert">{SCREEN_NOT_LOADED}</p>`.
- **`LoadScreen({ children }: { children: ReactNode })`**, a client component, in `src/components/load-screen.tsx`:
  - On the server and at hydration it draws only `<p className="text-muted" role="status">Opening…</p>`. It uses `useSyncExternalStore` with a server value of false, as the screens do today.
  - In the browser it draws `<LoadOrElse fallback={screenNotLoaded}>` around `<Suspense>` with that same "Opening…" line.
  - Why: a Durga screen never renders on the server. The pages are now static, so a date or a device value would otherwise be fixed at build time.
- **The six views:** `CustomersView()`, `DispatchView()`, `MoneyView()`, `StudMasterView()`, `RateMasterView()` and `ReportView({ name }: { name: ReportName })`. Each is `<LoadScreen>` around its lazy Durga screen, the same lazy import as today.
- **The pages** render only their view: no `createClient`, no read from `@/lib/data`, no `PageHead`, no `searchParams`.
- **`data.ts` stays as it is.** `customerBalances`, `findReceipts`, `goodsToSend` and `listStudItems` stay, because Home, Find, the API routes and the tests read them.

- [ ] **Step 1: Write the failing tests** in `tests/durga-screens.test.ts`, block "the other Durga screens".
  - `are their pages, alone`:
    - Each of the six view files imports `@/components/load-screen`, and has neither `@/lib/device-look` nor `look-new-only`.
    - None of the thirteen page files (five screens and eight reports) has `createClient`, `@/lib/data` or `PageHead`.
  - `wait for the browser, and say in one line when they cannot load`:
    - `renderToStaticMarkup` of `LoadScreen` around `<p>the screen</p>` holds `Opening…` and not `the screen`.
    - `renderToStaticMarkup(screenNotLoaded)` holds `role="alert"` and the sentence.
    - `LoadOrElse.getDerivedStateFromError()` is `{ failed: true }`, and a `LoadOrElse` in that state renders its fallback.
- [ ] **Step 2: Run** `npx vitest run tests/durga-screens.test.ts`. Expected: FAIL, because there is no `load-screen.tsx` yet and the pages read data.
- [ ] **Step 3: Write it,** as under Interfaces, and delete what Files lists. An import left unused goes; the exports of `src/lib` stay.
- [ ] **Step 4: Run** `npx vitest run tests/durga-screens.test.ts tests/frame.test.ts`, `npm run typecheck` and `npm run lint`. Expected: PASS, no errors.

### Task 4: Only Durga's Login, and nothing asks which look

**Files:**
- Modify, in `src/app/login/`:
  - `page.tsx`: only `ClassicLogin` in `<main>`;
  - `classic-login.tsx`: focus and keys always work, with no `classicNow`;
  - `actions.ts`: `signIn`, the e-mail form's action, goes, with whatever only it used.
- Delete: `src/app/login/form.tsx`.
- Modify: `src/lib/device-look.ts`, which keeps only `LOOK_KEY` and `LOOK_SCRIPT`.
- Modify: `src/app/globals.css`. The `.look-new-only` and `.look-classic-only` rules go, and `.look-classic-only` leaves the list of hidden classes.
- Modify: `handoff/practice-copy/cdp.mjs` (`signIn`).
- Test: `tests/classic.test.ts`.

**Interfaces:**
- **`device-look.ts`** = `LOOK_KEY = 'studflow-look'`, and `LOOK_SCRIPT`, which removes that key inside `try`.
- **`signIn(page, app, email)`**, in `cdp.mjs`, on `/login`:
  - puts the e-mail into `.clogin input[name="user"]` and `any-password` into `input[name="password"]`, with the value setter and an `input` event, as today;
  - calls `requestSubmit()` on `.clogin form`;
  - waits until the path is no longer `/login`.

- [ ] **Step 1: Write the failing tests** in `tests/classic.test.ts`, block "the look of this device". They replace `is the width alone` and `offers no way to choose a look`.
  - `is Durga's at every width: nothing is left to choose it`:
    - the export names of `device-look.ts`, sorted, are `['LOOK_KEY', 'LOOK_SCRIPT']`;
    - no file under `src/` contains `classicNow`, `onLookChange`, `classicShowing`, `CLASSIC_FROM_PX`, `look-new-only` or `look-classic-only`.
  - `signs in through Durga's Login only`:
    - `src/app/login/form.tsx` does not exist;
    - `login/page.tsx` names neither `LoginForm` nor `./form`;
    - `actions.ts` has no `export async function signIn(`.
  - The block's other two tests stay: `<html>` from the server, and the old choice cleared.
- [ ] **Step 2: Run** `npx vitest run tests/classic.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write it,** as under Files and Interfaces.
- [ ] **Step 4: Run** `npx vitest run tests/classic.test.ts tests/login-names.test.ts tests/frame.test.ts`, `npm run typecheck` and `npm run lint`. Expected: PASS, no errors.

### Task 5: Room for /billing, the budget gate

**Files:**
- Modify: `handoff/practice-copy/first-loads.mjs`.
- Modify, only if Step 3 needs it: `src/app/(app)/billing/classic-invoice.tsx` and `src/app/(app)/billing/use-found-bill.ts`.
- Create, only for Step 3b: `src/app/(app)/billing/found-bill-work.ts`.

- [ ] **Step 1: Write the check** in `first-loads.mjs`: `the billing page names Durga's Sales Invoice`. One of `/billing`'s scripts must hold `"cinv"`, her screen's class. A failed check counts as OVER.
- [ ] **Step 2: Build and measure.**
  - Run `bash handoff/practice-copy/build-practice.sh .`, then `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/first-loads.mjs`.
  - Expected: Durga's invoice is named, and every route is within 170 KB.
  - If `/billing` is within, write its figure and the bytes left in the ledger, and go to Task 6.
- [ ] **Step 3: Only while `/billing` is over,** do these one at a time, with a build and a measure after each:
  - **a. The bill list loads when first shown.** Durga's bill list (`BillList`) loads when Find or a found bill first shows it: `lazy()` inside `LoadOrElse`, with `SAY.needsInternet` as a `csay` line for its fallback, and a `Suspense` with no fallback. Find needs the cloud anyway.
  - **b. The found bill's work loads when first used.** `use-found-bill.ts` keeps its four states. The work that reads, changes or cancels a bill moves to `found-bill-work.ts`, reached with `import()`, together with `f.formFromInvoice`, `exactBill` and `distinctRates`. A failed import answers `{ ok: false, say: SAY.needsInternet }`.
  - Expected after each: the figure goes in the ledger, and `npx vitest run`, typecheck and lint stay green.
- [ ] **Step 4: Still over after 3b: stop.** Tell the owner the figures and what each further step would cost. Nothing more is built until they answer.

### Task 6: The walks

**Files:**
- Modify, in `handoff/practice-copy/`: `classic-check.mjs`, `classic-invoice-check.mjs`, `classic-party-check.mjs`, `classic-item-check.mjs`, `classic-dc-check.mjs`, `classic-pay-check.mjs`, `classic-rate-check.mjs`, `classic-report-check.mjs`, `classic-login-check.mjs`, `walk.mjs`, `widths.mjs`, `README.md`.

- [ ] **Step 1: Change them.**
  - **Every check of the new look goes:** a window below 1024 px showing it, frames counted before Durga's screen paints, `studflow-look` = `new` to reach it, and the new look's sign-in. What Durga's screens do stays.
  - **"Cannot load" sections.** Where a walk expects that a Classic screen cannot load and the new look opens (party, item, DC, payment, rate, report), it now expects `SCREEN_NOT_LOADED` in `main`, with the chunks blocked as today. The invoice walk's section goes: her screen is part of the page, and `outage.mjs` proves the copy.
  - **`classic-check.mjs`:**
    - It still checks that the old choice is cleared.
    - New (review focus 3):
      - on `/home`, Alt+N opens `/billing`;
      - on `/quotes`, Alt+N opens its own empty form and stays there;
      - on `/customers`, Alt+N opens Durga's New and stays on `/customers`;
      - Ctrl+K opens `/find`.
    - New (review focus 4), at 900 × 768:
      - `scrollWidth` is 1024;
      - the menu bar's first menu starts at 0;
      - Sign out is inside the window, and `elementFromPoint` at its middle is Sign out.
  - **`classic-login-check.mjs`:** at 390 × 844 in mobile emulation, `a phone gets Durga's Login, laid out 1024 px wide` (`clientWidth` is 1024, `.clogin` is shown).
  - **`walk.mjs`**, at 1366 × 768:
    - It keeps what no Durga walk covers:
      - money on a bill's page and its Undo;
      - the cancel rule;
      - Ctrl+K to the Find page;
      - found by P.O. number, and by a whole bill number;
      - Home for staff;
      - "nothing found" said in words;
      - a broken address.
    - These go: its own new bill, Same items again, Money received, Send goods and the "+" menu.
    - Its bill is the newest bill not cancelled, found as `first-loads.mjs` finds one (its `sql` helper).
  - **`widths.mjs`:**
    - Sizes: phones of 360 and 390 px in mobile emulation, a 900 px window, then 1024, 1093, 1280, 1366 and 1536.
    - A page may be wider than the window only up to 1024 px.
    - On the phones (review focus 1), `clientWidth` is 1024, and the menu bar is exactly as tall as at 1366, so its text was not enlarged.
    - At 1366 with `Page.setFontSizes({ fontSizes: { standard: 20 } })` (review focus 2), the menu bar and the status bar show.
    - The page list stays.
  - **`README.md`:** the words and counts of every changed walk, including `outage.mjs` and `first-loads.mjs`.
- [ ] **Step 2: Run each** with `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/<walk>`, on the build from Task 5. Expected: `0 failed` (or `ALL GOOD`) in each, and `widths.mjs` prints no line for any page.

### Task 7: The records and every check

**Files:**
- Modify: `CLAUDE.md`:
  - **"The new look, part 1" and "The clean look":** what remains is the clean styles of the pages with no Durga screen. The lines on the frame, `MENU`/`MAKE`, `?new` and the find box go, or now describe Durga's.
  - **"Durga only on the PC"** becomes "Durga everywhere (`specs/durga-everywhere-plan.md`, approved 8 Dec 2026)". It covers:
    - every width;
    - the viewport 1024 with no initial scale;
    - the frame at least 1024 px on screen, and never printed;
    - the invoice inside `/billing`, for the offline copy;
    - `LoadScreen` and its sentence;
    - Alt+N and Ctrl+K in `ClassicKeys`;
    - only Durga's Login.
  - **"Durga's Login":** "both looks drawn" becomes "only hers".
  - **The layout list:** `frame/` is Durga's bar, status bar and keys; add `components/load-screen.tsx`.
  - **The widths to look at, and the budget lines** with the new `/billing` figure.
- Modify:
  - `specs/new-look.md` and `specs/durga-look.md`: a status line each, saying the new look's frame and screens were removed on 8 Dec 2026;
  - `specs/sign-out-plan.md`: its Progress says built, committed `2823559`;
  - this file: Status and Progress.

- [ ] **Step 1: Run every check.** Expected: all green.
  - `npm test` and `npm run db:verify`: only the 2 known 011 grant tests may fail.
  - `npm run lint`: 0 errors.
  - `npm run typecheck`.
  - The practice build.
  - `first-loads.mjs`.
  - `print-check.mjs`: 28 jobs, 0 wrong (review focus 5).
  - `drive-check.mjs` and `desktop-check.mjs`.
  - `outage.mjs` and every walk from Task 6.
- [ ] **Step 2: Pictures for the owner:**
  - a 390 px phone showing Home, the billing page and the Login, each whole (Way A);
  - the PC at 1536;
  - a 900 px window.
- [ ] **Step 3: Write Progress, then stop** for the owner's yes to commit, push and deploy.
  - After the deploy, the owner tests on their own phone: open the live link, sign in with the User Name, open an invoice, and pinch to zoom.

**Later, not in this plan:**
- `repeatGoods`, the glance route and the `data-alt-n` marks stay, though no screen uses them now.
- The phone-only parts of the pages with no Durga screen (`max-side:`) now show only in a PC window narrower than 832 px.
- The 011 grant tests stay with the owner.

## Progress

- 8 Dec 2026: the design was approved ("Design OK") and this plan written; the owner: "Ok, continue".
- Built and checked on the practice copy on 8 Dec 2026, inline and solo (the owner's rule: no subagents, reviewers or mutation testing), test first. Not committed, pushed or deployed: each needs the owner's yes.
- **Task 1**: Durga's frame on every screen and never on paper (her rules in `@media screen`, `.app` at least 1024 px, the status bar the window's own width); the viewport `width=1024` with no initial scale; Alt+N and Ctrl+K in `ClassicKeys` (`appKey`); the find box a plain server form; the new look's frame, menus and "Make something new" gone.
- **Task 2**: `/billing` is Durga's Sales Invoice, imported by the page itself, so this PC's offline copy keeps it; the new look's bill screen and its leftovers in `useBillEditor` (the glance, Same items again, the restored note, More) gone. `outage.mjs` takes the internet away from the page and from its service worker: 12 of 12.
- **Task 3**: every other Durga screen loads when opened (`LoadScreen`: "Opening…", then her screen, or "This screen did not load. Check the internet, then press F5."); their pages hold no data; the new look's screens of those pages gone.
- **Task 4**: only Durga's Login (`login/form.tsx` and `signIn` gone); `device-look.ts` keeps `LOOK_KEY` and `LOOK_SCRIPT`; no file under `src/` asks which look shows.
- **Task 5**, the budget gate: with her invoice inside, `/billing` was 170.64 KB. The bill list and Find/Edit loaded when first used gave 0.23 KB: the build keeps a module whole, with every export any part of the page uses, lazy parts included. The owner chose "Way 1: move code": `formFromInvoice` moved to `src/lib/bill-reopen.ts`, which `/billing` reaches only through `found-bill-work.ts`. **169.98 KB, 20 bytes left.**
- **Task 6**, the walks: `signIn` fills Durga's Login; every Durga walk checks her screen on a phone (laid out 1024 px wide) and her one line when only her own file is held back (`filesHolding`); `walk.mjs` (Ctrl+K to the Find page), `widths.mjs` (phones of 360 and 390 px, a 900 px window, 1024 to 1536 px, 1366 with a 20 px font) and `classic-check.mjs` (Alt+N on Home, Quotations and the Party Master; a 900 px window; a phone) rewritten.
- **Task 7**, the records: CLAUDE.md; status lines in `specs/new-look.md`, `specs/durga-look.md` and `specs/sign-out-plan.md`.
- **Final self-review** (no reviewer, the owner's rule): fixed the Find page hiding its own box while results show (a rule for the new look's top box, which is gone), test first. Known, not fixed: after an outage that caught the first Find on the billing page, the bill list beside Find keeps saying "Find, Edit, Delete and Print need the internet" until F5, though finding by number works again at once (a retry needs about 20–30 bytes; `/billing` has 20). Home's own find box stays one of the phone-only parts (below). Left for later: two `.bill-total` CSS rules nothing uses. Review focus 1 checked: the browser reads Tailwind's `-webkit-text-size-adjust: 100%`, and a phone shows the same text sizes with or without it.
- Checks on the final code, fresh data each: `npm test` 1871 of 1873 and `db:verify` 334 of 336 (only the two known 011 ID-counter grant tests fail); lint 0 errors; typecheck clean. First loads: `/billing` 169.98 KB (20 bytes left), every other page 134 to 165 KB. `print-check.mjs` 28 jobs, 0 wrong (it now signs in through Durga's Login); `drive-check.mjs` 7 of 7; `desktop-check.mjs` 23 of 23; `outage.mjs` 12 of 12; `walk.mjs` 14 of 14; `widths.mjs` no line for any page; `classic-check.mjs` 41, login 29, invoice 107, party 110, DC 122, payment 113, item 131, rate 98, report 173, none wrong.
