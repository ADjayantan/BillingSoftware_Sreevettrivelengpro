# Step 9 of the Durga look: the Login, design and build plan

Status: **design approved 7 Dec 2026** (the owner: "Design OK"). The build plan follows the design.

The owner chose "Login next" after step 8, then **Way 2** (7 Dec 2026), after the pictures `login-ways.png` and `login-way1-1366.png`: Durga's Login window, and each person signs in with a short user name, as in Durga. Durga's screen: the master prompt's sections 4.1 and 7.9, and `login-redraw.png`. `specs/durga-look.md` (P3 to P5) already says: Durga's box and words on Supabase sign-in, Enter signs in, no Company Selection (one company).

## Why

The staff have signed in to Durga for years: a small peach window, User Name, Password, a red Exit and a green Login. On the office PC StudFlow should look and work the same, so nobody has to learn a new door. Sign-in is rare (the PC stays signed in for weeks), but it is the first screen a person sees.

## Goals

- **Durga's Login window** where Classic shows (a wide screen, 1024 px and up, in the Classic look): the band, the box on the left, the green box with **User Name** and **Password**, and **Exit**, **Clear** and **Login** with Alt+X, Alt+C and Alt+L. Enter in Password logs in. A refusal says Durga's words: *"Check Username or Password for Sign in"*.
- **Short user names**, as in Durga: capitals and digits, up to 15 characters, one per person (`OWNER`, `OFFICE`, `SURESH K`). Typed letters turn to capitals, as in Durga.
- **Exit closes StudFlow** in the PC app, as Durga's closes Durga.

## Not in this step

- **No User Entry screen.** Names are given with SQL (by Claude, with the owner's yes, or by the owner in the SQL editor) until Durga's User Entry is built ("users" is next in the order of work).
- **The new look does not change**: phones and the new look keep their e-mail sign-in.
- **No Company Selection** (one company), no password hint, no password change (User Entry and Password Change come later).
- **Durga's 15-character password limit is not copied**: Supabase keeps the passwords, and a longer one must still work.

## Must never happen

- A name's e-mail reaching anyone not signed in. The lookup's answer stays on the server.
- A wrong name and a wrong password saying different things (that tells a stranger which names exist).
- The secret key used anywhere else in sign-in, or the lookup callable without it.
- The PC flashing the new look's sign-in before Durga's window, or a phone getting Durga's window.
- The old program's maker, name or phone number copied anywhere (they are on Durga's Login).

## Constraints

- CLAUDE.md: "The secret key is used only by cron/admin code." Way 2 adds one exception, named in the owner's choice: the sign-in's name lookup. CLAUDE.md is changed to say so.
- Migration `015_login_names.sql`: append-only, the new-function checklist (`security definer`, `set search_path = ''`, a check of who calls, `revoke` from `public, anon, authenticated, service_role`, then `grant` to `service_role` only), `notify pgrst`.
- Classic speaks Durga's words, spelling corrected; StudFlow's own words where Durga said nothing, in easy English (`tests/frame.test.ts`).
- Text contrast at least 4.5 : 1. The login page within 170 KB of first-load JS; `/billing` unchanged.
- Practice copy only. Live: commit, push, migration 015, deploy, and the names, each with the owner's yes.

## Approaches

### The screen (the owner's choice)

1. **Way 1**: Durga's window, the e-mail typed in User Name. No database change.
2. **Way 2 (chosen)**: Durga's window, a short user name. A new column, and a lookup of the e-mail on the server.

### Finding the e-mail of a name (decided here)

Supabase signs in only with an e-mail (or a phone), so a name must become its e-mail first.

1. **Chosen: the server looks it up with the secret key.** A function `public.login_email(name)`, callable only by `service_role`, gives the e-mail of an active user's name. The sign-in (a server action) calls it through `admin.ts`, then signs in with that e-mail and the typed password. The browser never sees the e-mail.
2. A function anyone can call without signing in: anyone could collect e-mails by trying names. Refused.
3. Names as made-up e-mails (`OWNER` as `owner@<a fixed domain>`), no lookup: every account's e-mail in Supabase would change, and the real e-mails (password reset) would be lost. Refused.
4. Checking the password in SQL: it would get round Supabase's limit on sign-in tries, so a password could be guessed without end. Refused.

## Design decided here

Durga's behaviour is not known for these. Each is told to the owner with this design, to be corrected.

### The database (migration 015)

- `private.app_users.user_name text`, null until given. Shape: capital letters and digits, single spaces between words, 1 to 15 characters (`^[A-Z0-9]+( [A-Z0-9]+)*$` and `char_length <= 15`). Unique (`create unique index … (user_name)`; many nulls allowed).
- `public.login_email(p_user_name text) returns text`: refuses (42501) anyone but `service_role` (`auth.role()`, as `drive_link_secret` in 009); trims the typed name, joins spaces, turns it to capitals, and returns `auth.users.email` of the **active** user with that name, else null. Executable by `service_role` only.
- A name given or changed is an update of `private.app_users`, already written to the edit log (`app_users_log`).
- The go-live lines in CLAUDE.md gain one: `update private.app_users set user_name = '<NAME>' where user_id = (select id from auth.users where email = '<e-mail>');`

### Signing in

- A pure module `src/lib/login-form.ts` (no secret, used by the screen and the server): `LOGIN_SAY` (the words), `capitals(typed)`, and `loginKind(typed)`: with an `@` it is an **e-mail** (trimmed, small letters); else a **name** (trimmed, spaces joined, capitals), or **not a name** when it breaks the shape.
- **The User Name box also takes an e-mail.** Everyone can sign in before their name is given, and the owner keeps a way in if a name is mistyped in SQL.
- A server-only module `src/lib/login-names.ts` (`import 'server-only'`): `emailOfName(name)` calls `login_email` through `createAdminClient()`, checks the reply with Zod (null, or text of at most 320 characters with an `@`: not a strict e-mail pattern, which could refuse an address Supabase accepted), and returns the e-mail, null, or "not reachable". The only use of the secret key at sign-in.
- A server action `signInByName` in `src/app/login/actions.ts`, beside today's `signIn` (unchanged, the new look's). Zod on the form (User Name and Password up to 200 characters). Supabase signs in with the e-mail and the typed password, then the page goes to `next` (`safeNext`), as today. A name no one active has, or not a name, is put to Supabase as an address on the reserved `.invalid` domain, which can never be anyone's (decided while building, 7 Dec 2026: answering such a name without Supabase would say *"Check Username…"* while Supabase holds back tries and a real name says *"Too Many Tries…"*, telling a stranger which names exist).
- Durga's sentence for an empty box, an unknown or inactive name and a wrong password alike. A name that exists may answer a little later than one that does not (Supabase checks a password only for an account it has); Supabase's own e-mail sign-in differs the same way, and the words never do.
- Nothing is written to the logs.

### The screen (Durga's places, the Classic colours; `login-ways.png`)

- **Both looks are drawn by the server, CSS chooses**: the new look inside `look-new-only`, Durga's window inside a new `look-classic-only` (hidden, shown under `html[data-look='classic']` from 64rem). The Login has no data and is small, so it needs no lazy load and never flashes. A wrapper carries `look-new-only`, never an element with a display utility (a utility would beat the components layer).
- **The window** (660 px wide, centred on the Classic workspace grey `#ababab`): a title strip "Login" with the gear; the band **STUDFLOW** (bold serif, `#a800a8`: Durga's magenta, deep enough for 5.2 : 1 on the peach) where Durga names its maker; the box on the left with the owner's gear (`bill-art.ts`); the green box (`#c0ffc0`) with User Name and Password in Durga's blue; the say line in red under Password. No phone line, no "Last Modification".
- **Buttons**: Exit (`#e00000`, Classic's red, white letters), Clear (`#ffc080`, blue letters), Login (`#008000`, Classic's green, white letters), left to right as in Durga, with the underlined letters.

### Keys and behaviour

- Letters typed in User Name become capitals as typed (an e-mail too; the server makes it small again). The Password box is never changed.
- **Enter** in User Name goes to Password; in Password it logs in. **Alt+L** logs in, **Alt+C** clears, **Alt+X** exits. The keys act only while Durga's window shows.
- **Clear** empties both boxes and the say line and puts the cursor in User Name.
- While signing in, Login and Clear are grey.
- **After a refusal**: Durga's sentence, the Password box emptied, the cursor in Password (a mistyped password is the usual reason).
- **Exit**: in the PC app (`desktopBridge()` is there) the page closes its own window and StudFlow quits. Checked on 7 Dec 2026 on the PC app's development run at the practice copy, with three pages in its history: no new exe is needed. In a browser a page cannot close its tab: Exit is grey there, and its tip says to close the tab.
- **No internet** (the browser knows it is offline, or the cloud does not answer): *"Login needs the internet"*. Too many tries (Supabase says 429): *"Too Many Tries. Wait a Few Minutes and Try Again"*. Both keep what was typed and put the cursor on Login, so one press tries again.

### The practice copy

- The test users get names in `tests/db/harness.ts` (owner `OWNER`, staff `OFFICE`, the former staff `FORMER`, inactive), so the database tests and the practice copy have them.
- The practice sign-in (`local-check.mjs`) refuses the password `wrong-password` as Supabase does (400, `invalid_credentials`), so a refusal can be walked. Any other password still signs in.
- A new walk, `classic-login-check.mjs`: Durga's window at 1366 and 1536, the new look at 390 and at 1023, the keys, a refusal, a name and an e-mail signing in, Exit grey in Edge, and Exit closing the PC app's development run (`fresh.mjs --program`). Pictures beside Durga's for the owner.

## Left to the builder

- The exact sizes of the window's parts within the picture's proportions; the focus ring of the three buttons (visible, not colour alone).
- How the Classic form calls the action so that a network failure gives the sentence and a redirect still navigates.
- The names of tests and CSS classes.

## Later (the "users" step)

- Durga's User Entry: give and change names, passwords and the rights.
- Whether phones and the new look also take a user name.

---

# Build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Here the owner's rule decides: solo, inline (executing-plans); no subagents, reviewers or mutation testing.

**Goal:** Durga's Login window on a Classic PC, signing in with a short user name (or the e-mail), on today's Supabase sign-in.

**Architecture:** Migration 015 gives `private.app_users` a `user_name` and a `service_role`-only `login_email(name)`. A pure `login-form.ts` holds the words and reads what was typed; a server-only `login-names.ts` looks a name up with the secret key; `signInByName` signs in and answers words or where to go. The login page draws both looks and CSS shows one; Durga's window is a small client component.

**Tech Stack:** Postgres 15+ (PGlite in tests), Next.js 16 server actions and client components, supabase-js, Zod, Vitest, the practice copy in Edge and the PC app's development run (`cdp.mjs`, `fresh.mjs`).

**Spec:** the design above, `specs/durga-look.md` (P3 to P5), the master prompt's 4.1 and 7.9, `login-redraw.png`.

## Global constraints

- Durga's sentence, exactly: `Check Username or Password for Sign in`. StudFlow's own: `Login needs the internet`, `Too Many Tries. Wait a Few Minutes and Try Again`, the Exit tip `Close the browser tab to leave`.
- A name: `^[A-Z0-9]+( [A-Z0-9]+)*$`, at most 15 characters, unique, of an active user.
- `public.login_email` runs for `service_role` only (`auth.role()` inside, `grant execute … to service_role` only). The secret key is read at sign-in only through `createAdminClient()` in `src/lib/login-names.ts`.
- Nothing sent back to the browser holds an e-mail. An unknown name and a wrong password give the same words **and the same cursor place**.
- Colours: window `#ffe0c0`, workspace `#ababab`, band `#a800a8`, green box `#c0ffc0`, labels `#0000ff`, say line Classic's `.csay`, Exit `#e00000` (white), Clear `#ffc080` (`#0000ff`), Login `#008000` (white).
- Classic shows from 64rem under `html[data-look='classic']`; the new look's sign-in does not change. No real names, e-mails, GSTIN, bank or phone in code or tests. Migrations 001 to 014 and `tests/billing-math.test.ts` untouched.

## Review focus

1. **The cursor telling which part was wrong**: an unknown name and a wrong password must leave the cursor in the same box (Task 3 test, Task 4 walk).
2. **Keys acting while the new look shows**: on a 1023 px window Alt+L must not send the hidden Classic form (Task 4 walk).
3. **Pasting or an IME** (no key presses): the name still turns to capitals and signs in (Task 4 walk with `Input.insertText`).
4. **`next` leaving the site**: `//evil.example` lands on `/home` (Task 3 test).
5. **A press with no internet**: the sentence, not an error page (Task 4 walk, offline in Edge).

## Tasks

### Task 1: Migration 015 and its database tests

**Files:**
- Create: `supabase/migrations/015_login_names.sql`
- Create: `tests/db/login-names.test.ts`
- Modify: `tests/db/harness.ts` (the seeded users get `user_name`: owner `OWNER`, staff `OFFICE`, former `FORMER`)

**Interfaces:**
- Produces: `private.app_users.user_name text` (null allowed); `public.login_email(p_user_name text) returns text`.

- [ ] **Step 1: Write the failing tests** in `tests/db/login-names.test.ts` (style of `tests/db/drive-link.test.ts`; `email(actor, typed)` = `select public.login_email($1) as r`):
  - `finds the e-mail of an active name, typed any way`: `OWNER`, `owner`, `  Owner ` give `owner@studflow.test`; `office` gives `staff@studflow.test`.
  - `joins the spaces of a name`: the SQL editor sets the staff's name to `SURESH K`; `suresh   k` gives `staff@studflow.test`; set back to `OFFICE`.
  - `answers null for an unknown, empty, inactive or e-mail-shaped name`: `NOBODY`, `''`, `null`, `FORMER`, `owner@studflow.test` give null.
  - `refuses everyone but the server`: anon, owner, staff, stranger give 42501.
  - `keeps names in Durga's shape`: an update to `owner`, `'A'.repeat(16)`, `TWO  SPACES`, ` LEAD`, `TRAIL `, `O-NER`, `ÄBC` is 23514; `X` and `'A'.repeat(15)` are accepted.
  - `gives a name to one person only`: the staff set to `OWNER` is 23505.
  - `writes a name given into the edit log`: after the SQL editor's update, `private.audit_log` has an `app_users` row whose `new_row->>'user_name'` is the new name.
  - `is locked down`: `pg_proc.prosecdef` is true and `proconfig` holds `search_path=""` for `login_email`.
- [ ] **Step 2: Run** `npx vitest run tests/db/login-names.test.ts`. Expected: FAIL (`function public.login_email(unknown) does not exist`).
- [ ] **Step 3: Write `015_login_names.sql`**: the column, `check (user_name ~ '^[A-Z0-9]+( [A-Z0-9]+)*$' and char_length(user_name) <= 15)`, `create unique index app_users_user_name_key on private.app_users (user_name)`, the function as in the design (plpgsql, `stable security definer set search_path = ''`, 42501 unless `service_role`, `upper(regexp_replace(btrim(coalesce(p_user_name, '')), '\s+', ' ', 'g'))`, `is_active`), `revoke all … from public, anon, authenticated, service_role`, `grant execute … to service_role`, `comment on function`, `notify pgrst, 'reload schema'`. Add the names to the harness seed.
- [ ] **Step 4: Run** `npx vitest run tests/db/login-names.test.ts`, then `npm run db:verify`. Expected: all pass.

### Task 2: The words and the typing, pure

**Files:**
- Create: `src/lib/login-form.ts`
- Create: `tests/login-form.test.ts`
- Modify: `tests/frame.test.ts` (`src/lib/login-form.ts` joins the files that speak)

**Interfaces:**
- Produces:
  - `LOGIN_SAY: { check, needsInternet, tooMany, exitInBrowser }` (the four texts of the global constraints, `as const`).
  - `capitals(typed: string): string` (only `a` to `z` turned to `A` to `Z`, so the length, and with it the cursor, stays).
  - `type LoginKind = { kind: 'email'; email: string } | { kind: 'name'; name: string } | { kind: 'none' }` and `loginKind(typed: string): LoginKind`: trimmed; one `@` with text on both sides and no space is an e-mail in small letters; else spaces joined, capitals, and the name shape (at most 15) is a name; anything else is none.

- [ ] **Step 1: Write the failing tests**: `capitals('owner k')` is `'OWNER K'`; `capitals('owner@studflow.test')` is `'OWNER@STUDFLOW.TEST'`; `capitals('straße')` is `'STRAßE'` (same length); `loginKind(' Owner@StudFlow.Test ')` is `{ kind: 'email', email: 'owner@studflow.test' }`; `loginKind(' suresh   k ')` is `{ kind: 'name', name: 'SURESH K' }`; `loginKind('X')` is a name; `''`, `'   '`, `'A'.repeat(16)`, `'O-NER'`, `'ÄBC'`, `'owner@'`, `'@x'`, `'a b@c'` are none; `LOGIN_SAY.check` is Durga's sentence exactly.
- [ ] **Step 2: Run** `npx vitest run tests/login-form.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Write `src/lib/login-form.ts`.**
- [ ] **Step 4: Run** `npx vitest run tests/login-form.test.ts tests/frame.test.ts`. Expected: PASS.

### Task 3: The name lookup and the Classic sign-in, on the server

**Files:**
- Create: `src/lib/login-names.ts` (`import 'server-only'`)
- Modify: `src/app/login/actions.ts` (add `signInByName`; `signIn` and `signOut` unchanged)
- Create: `tests/login-names.test.ts`

**Interfaces:**
- Consumes: `login_email` (Task 1); `loginKind`, `LOGIN_SAY` (Task 2); `safeNext`; `createClient` (cookie session); `createAdminClient`.
- Produces:
  - `type NameLookup = { email: string } | { email: null } | { unreachable: true }` and `emailOfName(name: string): Promise<NameLookup>` (Zod on the reply: null, or a string of at most 320 characters with an `@`; an error or another reply is unreachable).
  - `type LoginAnswer = { say: string; focus: 'user' | 'password' | 'login' } | { go: string }` (`password`: emptied, then the cursor; `login`: both boxes kept, the cursor on Login) and `signInByName(form: FormData): Promise<LoginAnswer>` (fields `user`, `password`, `next`). It never redirects: the screen goes to `go` itself, so a failure of the call can be caught on the screen.

- [ ] **Step 1: Write the failing tests** (real supabase-js on PGlite as `tests/api/drive-link.test.ts`; `@/lib/supabase/admin` gives a client acting as `ACTORS.service`; `@/lib/supabase/server` gives a client whose `auth.signInWithPassword` is a stub that records its calls and answers per test):
  - `a name signs in with its e-mail and goes on`: `office` / `pw` / next `/billing` calls the stub with `{ email: 'staff@studflow.test', password: 'pw' }` and answers `{ go: '/billing' }`.
  - `an e-mail typed in capitals signs in as itself`: `OWNER@STUDFLOW.TEST`, next `''`, calls with `owner@studflow.test`, answers `{ go: '/home' }`.
  - `an unknown, inactive or misshapen name is refused exactly as a wrong password`: `NOBODY`, `FORMER`, `O-NER` answer `{ say: LOGIN_SAY.check, focus: 'password' }`, put to the stub as `no-such-name@studflow.invalid`; a wrong password for `OWNER` gives the same answer.
  - `the same for every name while Supabase holds back tries`: a 429 for `OWNER`, `NOBODY`, `O-NER` and an e-mail alike gives `{ say: LOGIN_SAY.tooMany, focus: 'login' }`.
  - `an empty box is asked for`: user `''` gives focus `user`; password `''` gives focus `password`; the stub not called. A box over 200 characters is refused.
  - `the cloud not answering`: an `AuthRetryableFetchError`, a 500, a thrown call, or a lookup that fails give `{ say: LOGIN_SAY.needsInternet, focus: 'login' }`; a failed lookup never reaches the stub. `emailOfName` itself: unreachable when refused (42501), or answered `42`, text without `@`, or text over 320 characters.
  - `next stays on the site`: next `//evil.example` answers `{ go: '/home' }`.
  - `no answer holds an e-mail`: `JSON.stringify` of every answer above has no `@`.
- [ ] **Step 2: Run** `npx vitest run tests/login-names.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Write `emailOfName` and `signInByName`.** Zod `safeParse` on the form (user and password at most 200, next a string), as `signIn` does.
- [ ] **Step 4: Run** `npx vitest run tests/login-names.test.ts`, then `npm run typecheck`. Expected: PASS, no errors.

### Task 4: Durga's window on the login page, its walk first

**Files:**
- Create: `handoff/practice-copy/classic-login-check.mjs` (in `program` mode, given as its argument with `fresh.mjs --program <port>`, it checks only Exit in the PC app)
- Modify: `handoff/practice-copy/local-check.mjs` (`/auth/v1/token` with the password `wrong-password` answers 400 `{ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }`)
- Create: `src/app/login/classic-login.tsx` (`'use client'`)
- Modify: `src/app/login/page.tsx` (the new look inside `<div className="look-new-only">`; `<ClassicLogin next={…} />` inside `look-classic-only`)
- Modify: `src/app/globals.css` (`.look-classic-only`; the window's classes, `@layer components`)

**Interfaces:**
- Consumes: `signInByName`, `LoginAnswer` (Task 3); `LOGIN_SAY`, `capitals` (Task 2); `desktopBridge` (`src/lib/desktop.ts`); `altLetter` (`src/lib/classic-keys.ts`); `classicNow` (`src/lib/device-look.ts`); `Drawing` and `GEAR`.
- Produces: `ClassicLogin({ next }: { next: string })`.

- [ ] **Step 1: Write the walk** (style of `classic-check.mjs`; fresh device, signed out; a check per line):
  - 1366 × 768: Durga's window shows and the new look's form does not; the title strip says `Login` (an `h1`); the band `STUDFLOW`; the labels `User Name`, `Password`; the buttons in order `Exit|Clear|Login`, with x, C and L underlined; no ten digits and no `ER SOFTWARE` in the page's text; the cursor in User Name; the computed colours of the band, the green box and the three buttons are the global constraints'.
  - Typing `office` (key presses) shows `OFFICE`; Enter puts the cursor in Password; `wrong-password` and Enter show Durga's sentence, empty the Password box and leave the cursor there, still on `/login`.
  - `NOBODY` with any password: the same sentence, the cursor in Password (review focus 1).
  - Alt+C empties both boxes and the sentence and puts the cursor in User Name.
  - Exit is grey with the tip `Close the browser tab to leave`; Alt+X leaves the page on `/login`.
  - Offline (`Network.emulateNetworkConditions`), Login gives `Login needs the internet` (review focus 5); online again.
  - `office ` pasted (`Input.insertText`, review focus 3), a password, Alt+L: `/home`. Cookies cleared; `owner@studflow.test` and Enter: `/home`. `/login?next=/billing`, `OWNER`: `/billing`.
  - 1023 × 768 and 390 × 844 (mobile): the new look's form and not Durga's window; at 1023, `office`, a password in the new look's boxes left empty, Alt+L stays on `/login` with no request sent (review focus 2). A device in the new look (`studflow-look` = `new`) at 1366: the new look.
  - Pictures: `login-classic-1366.png`, `login-classic-1536.png`, `login-refused-1366.png`, `login-new-390.png`.
  - Program mode: Exit is not grey; Alt+X closes the program (its debugging port stops answering).
- [ ] **Step 2: Build and run it red**: `bash handoff/practice-copy/build-practice.sh .`, then `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-login-check.mjs`. Expected: FAIL at the first Durga check.
- [ ] **Step 3: Write the window, the page and the CSS** to the design (sizes as in `login-ways.png`). The keydown listener acts only while `classicNow()`. Login sends `signInByName` in a transition, guarded by `navigator.onLine`, inside `try`; a thrown call shows `needsInternet`; `{ go }` is followed with `window.location.replace(go)`; after `{ say, focus }` the Password box is emptied when focus is `password`. Login and Clear grey while waiting.
- [ ] **Step 4: Build and run the walk green**, in Edge and in program mode (`node handoff/practice-copy/fresh.mjs . --program 9451 handoff/practice-copy/classic-login-check.mjs program`). Expected: `N passed, 0 failed` in both.

### Task 5: The rules, the budget and every check

**Files:**
- Modify: `CLAUDE.md` (the secret-key line names the sign-in's name lookup; a section "Durga's Login (migration 015, `specs/durga-login-plan.md`)"; the go-live line for names; migrations 001–015)
- Modify: `specs/durga-look.md` (the Login line and order item 6: built in step 9)
- Modify: `handoff/practice-copy/README.md` (the new walk), `handoff/practice-copy/first-loads.mjs` (`/login` fetched with `credentials: 'omit'`)
- Modify: `specs/durga-report-plan.md` (Progress: committed `e08438c`, pushed, deployed `dpl_9CR2KFWzmy5TpkXUEtBo9ov1e7zj`)
- Modify: this file (Progress)

- [ ] **Step 1: Run every check**: `npm test` (only the 2 known 011 grant tests may fail), `npm run db:verify`, `npm run lint`, `npm run typecheck`, the practice build, `first-loads.mjs` (`/login` within 170 KB, `/billing` still 169.50 KB), every walk of `all-walks.sh`, `print-check.mjs` (28 print jobs, 0 wrong). Expected: all green.
- [ ] **Step 2: Pictures for the owner**: the walk's pictures beside `login-redraw.png` (its phone number hidden).
- [ ] **Step 3: Write Progress**, then stop for the owner's yes to commit, push, run 015 on the live database, deploy, and give the names.

## Progress

Built and checked on the practice copy on 7 and 8 Dec 2026. Committed as `bfbb469` and pushed, deployed live on 8 Dec 2026 (`dpl_GGpFJSr654N6MBCacv36BrAczyKg`), migration 015 run on the live database, and the company account given the user name OWNER: each with the owner's yes.

- **Task 1**: `015_login_names.sql` as planned, 16 tests in `tests/db/login-names.test.ts`. The test database's Supabase stand-in now lets `supabase_postgres` read `auth.users`, as the live project does (checked there, read only); the older databases the tests build (before 015) get no names. `login_email` joins the deliberate list of `service_role` functions in `tests/db/schema.test.ts`.
- **Task 2**: `login-form.ts` as planned. A name is made capitals by `capitals()`, a to z only, so the browser and SQL never disagree about a letter like ß. `actions.ts` joins the files `tests/frame.test.ts` reads, as it gives words to the screen.
- **Task 3**: `login-names.ts` and `signInByName`, 11 tests. An unknown, inactive or misshapen name is put to Supabase as `no-such-name@studflow.invalid` instead of being refused without asking: otherwise, while Supabase holds back tries, a real name would get "Too Many Tries" and a made-up one Durga's sentence (the design now says so). The answers' cursor places gain `login`, for "Login needs the internet" and "Too Many Tries": both boxes are kept. A 5xx or a call that throws also says "Login needs the internet".
- **Task 4**: `classic-login.tsx`, the page and the CSS. The gears come drawn by the server (`mark`, `gear`), so no drawing code loads in the browser. User Name shows capitals by CSS, so the cursor never jumps and typing through an IME keeps working; the server makes the name capitals. Login runs without a transition (an error thrown there would open the error page). Exit in a browser is grey with its tip. `local-check.mjs` refuses any address but the practice owner and staff, as Supabase refuses an unknown one. `classic-login-check.mjs` 32 of 32 in Edge and 4 of 4 in the PC app.
- **Task 5**: CLAUDE.md (the secret key's one new use, a Login section, the go-live line for names, migrations 001–015), `specs/durga-look.md`, the Progress of this file and of `durga-report-plan.md`, the practice README; `first-loads.mjs` measures `/login` as a signed-out visitor gets it. `tests/billing-math.test.ts` keeps its SHA-256; migrations 001–014 untouched; typecheck clean; lint 0 errors (the 3 known warnings of `tests/db/party-master.test.ts`); `npm test` 1859 of 1861 and `db:verify` 334 of 336, the 2 failing being the known ID-counter grant tests of 011. First loads: `/login` 135.42 KB, `/billing` still 169.50 KB (the same bytes). Every walk green on the last build: report 174, Classic 33, walk, outage, invoice 114, party 117, DC 124 (run again alone: in the batch its practice copy did not start in time, before any check), pay 118, item 135, rate 103, print 28 jobs and 0 wrong, Drive 7, PC app 21; widths as before (the month list, 16 px). Pictures beside Durga's: `login-built-beside.png`, with the old program's phone number hidden.

Choices made on the way, told to the owner to be corrected:

- After "Login needs the internet" or "Too Many Tries" both boxes keep what was typed and the cursor goes to Login; only Durga's refusal empties Password.
- A name copied out of the User Name box comes out in small letters (it is drawn in capitals); signing in with it works the same.
- Names are given in the SQL editor until Durga's User Entry exists (the "users" step); a person without a name signs in with the e-mail.
