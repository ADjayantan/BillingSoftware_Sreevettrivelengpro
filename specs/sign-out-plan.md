# Durga only on the PC, and Sign out on its status bar: design and build plan

Status: **design approved 8 Dec 2026** (the owner: "Design OK"); **built and committed as `2823559`** the same day; pushed and deployed live with `f0a4b78` on 9 Dec 2026. Its look rule (Durga from 1024 px, the new look below) was replaced the same day by `specs/durga-everywhere-plan.md`; Sign out on the status bar stays.

The owner decided on 8 Dec 2026, after the pictures `new-look-fix.png` and `classic-ways.png` (made on the practice copy, changed in the browser only):

- "Yes, fix it";
- **"Way 1"**: Sign out on the status bar;
- **"Durga only on PC"**: "Durga UI thaan venum", so the PC no longer offers the new look.

## Why

On 8 Dec 2026, after Durga's Login went live, the owner opened the live app and said it was "not like Durga". Their Chrome had the new look stored, and the way back, "Classic look", could not be seen. The new look's menu row scrolls sideways with no scrollbar, and "Classic look" and "Sign out" sit at its end. Measured on the practice copy, both are out of sight at **every PC width, 1024 to 1536 px**: the row is at most 1300 px, and its content is 1306 px below 1280 px and 1518 px from 1280 px. So a PC that once pressed "New look" on Durga's status bar had no visible way back. The walk (`classic-check.mjs`) clicked "Classic look" by script, which works out of sight too, so it never noticed.

In Durga's look, Sign out is only on the More page (Utilities → More), so Durga's Login is hard to reach.

## Goals

- **A PC always shows Durga's look.** A PC here means a window 1024 px or wider, the width from which Durga's look already shows.
  - There is no "New look" button and no "Classic look" button.
  - A PC that chose the new look before shows Durga's look anyway, and that old choice is cleared.
- **Sign out is in sight on every Durga screen**, on the status bar.
- **Below 1024 px** (phones, tablets, a narrow window) the new look stays as today.
  - Its menu row keeps every entry in sight from 832 px, More included.
  - Sign out stays on More.

Not goals:

- a question before signing out;
- a change to Exit or Durga's menus;
- changes to the phone layout or the sign-in pages.

Must not happen: anything that signs a PC out by habit. A signed-out PC cannot open StudFlow without the internet; a signed-in one opens the billing page and keeps bills while the internet is down.

## Approaches

The look on the PC (the owner chose):

- **Durga only, chosen.** One look on the PC, so nobody can get lost in the other. The white look stays for phones and tablets.
- Both looks with a switch, both buttons kept in sight (the first design of this file, with `new-look-fix.png`). Not taken: it keeps the white look on PCs, which the owner does not want.

Sign out in Durga's look (the owner chose, from pictures of all three):

- **Way 1, chosen**: a Sign out button on the status bar. Always in sight, one click; Exit stays as it is.
- Way 2: Utilities → Sign out (Alt+U, then S). Out of sight until the menu opens.
- Way 3: Exit asks, then signs out, as Durga's Exit closes Durga. Not taken: staff who leave by Exit every evening would be signed out, and with no internet the next morning there would be no billing.

## The design

**Which look shows:**

- The width alone decides: Durga's look from 1024 px, the new look below.
- `<html>` carries `data-look="classic"` from the server, so the many Durga rules in the CSS stay as they are.
- The small script in `<head>` now only removes the old stored choice (`studflow-look`).

**Durga's status bar:**

- It reads: company | year | connection | … | **Sign out**. "New look" leaves it.
- Sign out is drawn in the bar's own button style, without the icon, as Durga's bar has none.
- It is the same Sign out as everywhere else:
  - it takes this PC's copy of customers and products, the company name and the offline page off the device;
  - it asks first only when bills still wait on this PC (they stay, and go when someone signs in again);
  - it then opens Durga's Login.

**The new look's row:**

- It loses "Classic look" and "Sign out". They showed only from 1024 px, where Durga's look now always shows.
- Below 1024 px it reads: Home | Bills, Quotes, Customers, Money received | Products, Send goods, Job work, Metal rates | More.
- The spacing is tightened only if it does not fit from 832 px.

**What stays:**

- Exit, Durga's menus and every Durga screen;
- the PC app (it opened in Durga's look already);
- the phone layout, the More page and both sign-in pages.

**Records:**

- `CLAUDE.md` and `specs/durga-look.md` (its decision 0, "both looks, with a switch") say "Durga only on the PC" from 8 Dec 2026.
- `specs/durga-login-plan.md`'s Progress gets its stale line corrected.

## Constraints

- The frame is around the static `/billing`, which has 516 bytes of first-load JS left. This change takes the switch's code off every page and adds none: the status bar is drawn by the server and reuses the Sign out already on every page.
- Easy English; contrast at least 4.5; CSS classes in `@layer components`.

## How we know it works

**Tests (Vitest):**

- the look rule is the width alone;
- the script clears the old choice, also when storage is blocked;
- the status bar has Sign out and no "New look";
- no file draws a look switch any more.

**`classic-check.mjs`**, in Edge on the practice copy:

- a PC with the old choice stored still shows Durga's look, and the choice is gone;
- Sign out is in sight on the status bar (inside the window, not only clickable by script), and nothing says "New look";
- pressing Sign out opens Durga's Login, and signing in again shows Durga's look;
- below 1024 px the new look's row has nothing past its edge from 832 px.

**The other walks:**

- The new look's walks (`walk.mjs`, `outage.mjs`) move to a 1000 px window, where the new look still shows.
- The Durga screens' walks lose their "New look" / "Classic look" clicks and check instead that a stored new look changes nothing on the PC. Their new-look checks use a window below 1024 px, as they already do at 900 px.

**Every walk**, plus `npm test`, `db:verify`, lint, typecheck, build and `first-loads.mjs` (`/billing` within 170 KB).

**Pictures** at 1036 px (the owner's Chrome) and 1536 px.

## Left to the builder

Class names, test names, and the exact spacing if the row needs any.

# Build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Here the owner's rule decides: solo, inline (executing-plans); no subagents, reviewers or mutation testing.

**Goal:** a PC (a window 1024 px or wider) always shows Durga's look, with Sign out on its status bar; below 1024 px the new look stays, its top row in sight from 832 px.

**Architecture:** the width alone decides. `<html data-look="classic">` comes from the server; the CSS already shows Durga's look only from 64rem; `device-look.ts` keeps one rule, `classicShowing(width)`. The switch goes, and the head script only clears the old choice. Durga's status bar ends with the frame's own `SignOut`, which now asks the cloud first and changes nothing on the device without it.

**Tech Stack:** Next.js 16 (server components, the existing `signOut` action), React 19, Tailwind 4 in `@layer components`, Vitest, the practice copy in Edge and the PC app's development run (`cdp.mjs`, `fresh.mjs`).

**Spec:** the design above; `specs/durga-look.md` (decision 0, step 1); `specs/durga-login-plan.md` (Durga's Login, where Sign out lands).

## Global constraints

- Durga's look from `CLASSIC_FROM_PX` = 1024 (the CSS's `64rem`), the new look below. `<html lang="en-IN" data-look="classic">` comes from the server; nothing on a device chooses a look.
- The old choice is `localStorage['studflow-look']`. `LOOK_SCRIPT` only removes it, inside `try`; it never throws and never touches `<html>`.
- The status bar reads company | year | connection | space | **Sign out**: `<button class="cs-out">` in the bar's button style (`#e1e1e1`, border `#adadad`, 13 px black; hover `#e5f1fb` with `#0078d7`), no icon.
- Sign out's words: the question when bills wait, as today; when the cloud cannot be reached, `Sign out needs the internet. Nothing on this device was changed.`
- The new look's row at 832 to 1023 px: Home | Bills, Quotes, Customers, Money received | Products, Send goods, Job work, Metal rates | More, nothing past its edge. Nothing of the new look changes from 1024 px.
- The frame stays without data and `/billing` static; `/billing` first-load JS within 170 KB and not above today's 169.50 KB.
- Easy English; contrast at least 4.5; no real names, e-mails, GSTIN, bank or phone in code or tests; migrations 001 to 015 and `tests/billing-math.test.ts` untouched. No commit, push or deploy without the owner's yes.

## Review focus

1. **Sign out with no internet, or with the cloud down** (a power cut, a dropped line; now one click away on every PC screen). Today it takes the copy, the company name and the offline page off the device first, then fails into the error page: that PC can no longer bill offline. Expected: nothing changes, and it says so (Task 1, the walk's offline press).
2. **Sign out with a bill on the PC**, typed and not saved or waiting to go out: the question names the bills; No keeps the bill on the screen and the PC signed in (Task 4, the invoice walk).
3. **A long company name and the longest connection words at 1024 px**: Sign out stays inside the bar, in sight (Task 1, the walk).
4. **Sign out inside the PC app**: the same window shows Durga's Login (Task 5, `desktop-check.mjs`).

## Tasks

### Task 1: Sign out on Durga's status bar, the switch gone, its walk first

**Files:**
- Modify: `handoff/practice-copy/classic-check.mjs`, `tests/frame.test.ts`
- Modify: `src/components/frame/classic-status.tsx`; `src/app/(app)/layout.tsx` (the top row loses `LookSwitch`, the `SignOut` span and the spacer before them; its comments say the width chooses)
- Delete: `src/components/frame/look-switch.tsx`
- Modify: `src/components/sign-out.tsx`
- Modify: `src/app/globals.css` (`.cs-switch` becomes `.cs-out`; `.classic-status form` a flex box; `.cs-out svg` hidden)

**Interfaces:**
- Consumes: `api` and `isDown` (`src/lib/api-client.ts`, already in every page), `GET /api/ping` (session, network and database in one read).
- Produces: `SignOut({ className })` as today, with one step first: `api('/api/ping', 'GET', undefined, 8000)`; when `isDown`, `window.alert` with the sentence and nothing else happens. Then the question, the copy, the shell, the company name and `signOut()` as today. A 401 goes on: the cloud has already let this device go.

- [ ] **Step 1: Write the walk** (`classic-check.mjs`; a check per line; a missing button gives a FAIL line, never a stop):
  - After `signIn`: `studflow-look` = `new`, then `/home`, waiting for `main` only. `a PC that chose the new look before shows Durga's look` (`data-look` classic, the menu bar shown, the top row hidden) and `and that choice is gone` (the key is null). The Alt key checks after it stay.
  - At 1024 × 768, 1036 × 703, 1366 × 768 and 1536 × 864: `Sign out is in sight on the status bar at <w> px`: `.classic-status .cs-out` inside the window, `elementFromPoint` at its middle is that button, the bar's text ends with `Sign out`. Pictures `home-1036`, `home-1536`.
  - At 1024: a 60-letter company name and `No internet · 2 bills kept here` written into the bar's cells, for measuring only: Sign out still in sight (review focus 3).
  - `nothing on the PC offers another look`: the page's `textContent` has neither `New look` nor `Classic look`.
  - The switch's clicks (today's last block) go. At 1023 × 768: `in the new look Alt+T opens nothing`. At 832, 900, 1000 and 1023: `the new look's row has every entry in sight at <w> px` (`.top-nav-in` scrollWidth not above clientWidth, More inside the row). Picture `new-look-900`.
  - Last, at 1366 × 768: offline (`Network.emulateNetworkConditions`), a real mouse click on Sign out (`Input.dispatchMouseEvent` at its middle): `with no internet Sign out changes nothing and says so` (the log `browser alert box: ` + the sentence; still `/home`; `studflow-company` as before the click). That one log line is taken out of the errors. Online, a real click: `Sign out opens Durga's Login` (`/login`, `.clogin` shown, `studflow-company` empty). `signIn` again: `signing in again shows Durga's look`.
- [ ] **Step 2: Run it red** on today's practice build (made from `bfbb469`): `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-check.mjs`. Expected: FAIL at the old choice and the menu bar checks after it, at every Sign out line and at `nothing on the PC offers another look`; the run reaches its summary.
- [ ] **Step 3: Write the failing test** in `tests/frame.test.ts`, "the frame": `ends Durga's status bar with Sign out, and offers no other look`. In the frame's HTML the `<footer class="classic-status">` holds `<button class="cs-out" type="submit">` and its text (tags taken out) ends with `Sign out`; the `<nav class="top-nav">` has no `Sign out`; the whole HTML has neither `New look` nor `Classic look`.
- [ ] **Step 4: Run** `npx vitest run tests/frame.test.ts`. Expected: FAIL (the bar ends with `New look`).
- [ ] **Step 5: Write it**: `ClassicStatus` ends with `<SignOut className="cs-out" />` after its spacer; the top row and `SignOut` as under Interfaces; the CSS as under Files, in `@layer components`.
- [ ] **Step 6: Run** `npx vitest run tests/frame.test.ts tests/classic.test.ts`, `npm run typecheck`, `npm run lint`. Expected: PASS, no errors.

### Task 2: The width alone decides

**Files:**
- Modify: `src/lib/device-look.ts`, `src/app/layout.tsx`, `src/components/frame/classic-keys.tsx`
- Modify: `tests/classic.test.ts` ("the look of this device")

**Interfaces:**
- Produces, the whole of `device-look.ts`: `LOOK_KEY = 'studflow-look'`; `CLASSIC_FROM_PX = 1024`; `classicShowing(width: number): boolean`; `LOOK_SCRIPT: string`; `classicNow(): boolean` (the window's width); `onLookChange(change: () => void): () => void` (the `(min-width: 1024px)` media query only). `Look`, `lookFrom`, `keepLook` and `LOOK_EVENT` go. The screens' `useSyncExternalStore(onLookChange, classicNow, () => false)` stays as it is.

- [ ] **Step 1: Write the failing tests**, in place of today's three:
  - `is the width alone: Durga's look from 1024 px`: `CLASSIC_FROM_PX` is 1024; `classicShowing` is true at 1024 and 1536, false at 1023 and 390.
  - `offers no way to choose a look`: the module's export names, sorted, are exactly the six above.
  - `is Durga's on <html> from the server`: the root layout rendered with `renderToStaticMarkup` contains `<html lang="en-IN" data-look="classic">`.
  - `clears the choice a device made before, even when storage is blocked`: `LOOK_SCRIPT` run as `new Function('document', 'localStorage', LOOK_SCRIPT)` removes `studflow-look` and nothing else, and leaves `document.documentElement.dataset` empty; with a `removeItem` that throws, it does not throw.
- [ ] **Step 2: Run** `npx vitest run tests/classic.test.ts`. Expected: FAIL (`classicShowing(1536)` is false with one argument; `<html lang="en-IN">` has no `data-look`).
- [ ] **Step 3: Write it.** The root layout also drops `suppressHydrationWarning` and its comment: nothing of ours writes on `<html>` before React any more. `ClassicKeys` asks `classicNow()`.
- [ ] **Step 4: Run** `npx vitest run tests/classic.test.ts tests/frame.test.ts`, `npm run typecheck`, `npm run lint`. Expected: PASS, no errors.

### Task 3: The walk green, the row from 832 px

**Files:**
- Modify, only if a row line fails: `src/app/globals.css` (`.top-nav-in`, `.top-link`, below `lg` only)

- [ ] **Step 1: Build and walk**: `bash handoff/practice-copy/build-practice.sh .`, then `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-check.mjs`. Expected: `N passed, 0 failed`, or only row lines failing.
- [ ] **Step 2: Only if a row line fails**: below `lg`, the row's side padding from 28 px to 16 px, then each entry's from 8 px to 6 px, until 832 px fits. Build and walk again. Expected: `N passed, 0 failed`.
- [ ] **Step 3: Look at** `pictures-classic/home-1036.png`, `home-1536.png` and `new-look-900.png`: Sign out at the right end of the bar, the row whole.

### Task 4: The other walks

**Files:**
- Modify: `handoff/practice-copy/classic-invoice-check.mjs`, `classic-item-check.mjs`, `classic-party-check.mjs`, `classic-rate-check.mjs`, `classic-report-check.mjs`, `classic-login-check.mjs`, `walk.mjs`, `outage.mjs`, `README.md`

- [ ] **Step 1: Change them:**
  - Where a walk clicks "New look" or "Classic look", it sizes the window instead: 1000 × 768 for the new look, 1366 × 768 for Durga's screen again (invoice, item, party, rate). Where it stores `studflow-look` = `new` to reach the new look, it uses 1000 × 768 (the rate walk's bill, the report walk's notes). The check names say the width.
  - Each Durga screen's walk adds `with the old choice stored, a PC still shows <screen>`: `studflow-look` = `new`, the page again at 1366 × 768, Durga's screen there (`.cinv`, `.citem`, `.cparty`, `.crate`, the Sales Register).
  - `classic-login-check.mjs`: `a new device starts in Classic` becomes `<html> is Durga's look from the server`; the device in the new look becomes `a PC with the old choice stored gets Durga's window, and the choice is cleared`.
  - Review focus 2, in the invoice walk after `after a reload the bill comes back from this PC`: the status bar's Sign out with that bill on the screen. `the question names the bills on this PC, and No keeps the bill and the session` (the log `browser confirm box: … still on this device …`; still `/billing`, its 3 lines). That log line is taken out of the errors.
  - `walk.mjs` and `outage.mjs` run at 1000 × 768 and store no look. A check that fails only because 1000 px shows less of the new look moves to what 1000 px shows (a ruling in the ledger).
  - `README.md`: the words and counts of every changed walk, `classic-check.mjs` too.
- [ ] **Step 2: Run each** with `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/<walk>`. Expected: `0 failed` in each.

### Task 5: The records and every check

**Files:**
- Modify: `CLAUDE.md` (a section "Durga only on the PC (`specs/sign-out-plan.md`, approved 8 Dec 2026)": the width alone, no switch, the old choice cleared; Sign out on the status bar and on More, asking the cloud first and changing nothing without it; nothing signs a PC out by habit, Exit stays Home)
- Modify: `specs/durga-look.md` (its Status, stale since 1 Dec: approved, steps 1 to 9 built and live; decision 0 and the step 1 lines on the switch: "8 Dec 2026: Durga only on the PC")
- Modify: `specs/durga-login-plan.md` (Progress: committed `bfbb469`, pushed, deployed `dpl_GGpFJSr654N6MBCacv36BrAczyKg`, 015 run on the live database, the company account named OWNER)
- Modify: `handoff/practice-copy/desktop-check.mjs` (review focus 4: before the second start, at 1366 × 768, the status bar's Sign out shows Durga's Login in the same window; then sign in again)
- Modify: this file (Progress)

- [ ] **Step 1: Run every check**: `npm test` (only the 2 known 011 grant tests may fail), `npm run db:verify` (the same 2), `npm run lint` (0 errors), `npm run typecheck`, the practice build, `first-loads.mjs` (`/billing` not above 169.50 KB), `widths.mjs`, every walk in the README, `print-check.mjs` (28 jobs, 0 wrong), `drive-check.mjs`, `desktop-check.mjs`. Expected: all green.
- [ ] **Step 2: Pictures for the owner**: Durga's look at 1036 px (their Chrome) and 1536 px, Sign out on the status bar; the new look at 900 px.
- [ ] **Step 3: Write Progress**, then stop for the owner's yes to commit, push and deploy.

Later, not in this plan: pieces of the new look drawn only from 1024 px (the office group on the top row, the `Alt N` hint, the long connection words) are now never seen; they stay until the new look is next tidied. The notes "… is on the PC, in the Classic look" stay: still true.

## Progress

Built and checked on the practice copy on 8 Dec 2026, inline and solo (the owner's rule). Committed as `2823559` on the owner's yes; pushed and deployed live with `f0a4b78` on 9 Dec 2026, each on its own yes.

- **Task 1**: Sign out at the end of Durga's status bar (`.cs-out`, the bar's own button, without the icon); the switch and `look-switch.tsx` gone. Sign out asks `/api/ping` first (8 s): offline or with the cloud down it changes nothing and says so. `classic-check.mjs` was rewritten first: 17 of 44 on the old build, 44 of 44 now.
- **Task 2**: `device-look.ts` is the width alone (six exports); `<html data-look="classic">` comes from the server and `suppressHydrationWarning` is gone; `LOOK_SCRIPT` only takes away `studflow-look`.
- **Task 3**: the new look's row was 863 px wide in an 832 px window. Below `lg` the row's side padding is now 16 px and each entry's 6 px (the underline follows): whole from 832 to 1023 px.
- **Task 4**: the other walks size the window instead of clicking a switch; each Durga screen's walk checks a PC with the old choice stored; the invoice walk presses Sign out with a bill on the screen (the question names the bill; No keeps the bill and the session); `walk.mjs` and `outage.mjs` run at 1000 × 768.
- **Task 5**: the records (CLAUDE.md, `specs/durga-look.md`, `specs/durga-login-plan.md`) and Sign out in the PC app (`desktop-check.mjs`). `npm test` 1861 of 1863 and `db:verify` 334 of 336, the 2 failing being the known ID-counter grant tests of 011; lint 0 errors; typecheck clean. First loads: `/billing` 169.38 KB (0.12 KB less). Widths as before (the month list, 16 px). Every walk green on the last build: walk 48, outage 13, Classic 44, invoice 116, party 118, DC 124, pay 118, item 136, rate 104, report 175, login 32 (and 4 in the PC app), print 28 jobs and 0 wrong, Drive 7, PC app 23.

The same day, while the checks ran, the owner: "remove the new look", then "Durga on every PC size" and "Durga on phones too". That is the next step, with its own design; this step stands as it is (Sign out on the status bar, no switch).
