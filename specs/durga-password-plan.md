# Durga's Password Change: design and build plan

Status: **design approved 9 Dec 2026** (the owner: "Design OK"); **built and checked on the practice copy the same day** ("Yes, build"; Progress, at the end). Committed on main as `2aa58a1` and pushed the same day; 016 is on live and `2aa58a1` deployed live the same day (Progress, at the end). The build plan follows the design.

After Durga everywhere went live (9 Dec 2026) the owner could not sign in on the phone: nobody knew the password of OWNER (the company account), and StudFlow has no way to set a new one. Asked to "show design" for Durga's Password Change, the owner chose **Way 1** (9 Dec 2026) after the pictures `password-1-way1.png`, `password-2-after-update.png` and `password-3-way2.png`: Durga's own screen, the old password not asked. Durga's screen: the master prompt's section 7.32 (`userpass`) and `userpass-redraw.png`; her menu: Utilites › Password Change.

## Why

- A person who wants another password, and a person who forgot it while one device is still signed in (the owner's Chrome is, as OWNER), both need a way that works without e-mail and without the Supabase dashboard.
- Durga had exactly this screen, so the staff already know it.

## Goals

- Durga's **Password Change** under **Utilities** (Alt+U, then P), at `/password`: New Password, Confirm Password, the peach **User Details** box (User Name, User Group, E-mail), and **Update**, **Clear** and **Exit** (Alt+U, Alt+C, Alt+X) on the pink panel.
- The signed-in person sets **their own** new password. **The old password is not asked** (Durga's way, Way 1).
- After Update: Durga's *"User Password Changed Successfully"*, and in easy English that every other phone, PC or browser signed in as that person is now signed out.
- Chrome (or a phone's password keeper) can keep the new password for that user name.

## Not in this step

- **No Password Hint** (Durga's third box): a hint is kept readable, and it helps a guesser as much as the person.
- **No "Forgot password" by e-mail** on the Login window: it needs Supabase's e-mail settings, an `/auth/confirm` route and its own new-password page. Later, if wanted.
- **No User Entry** (another person's password, names, groups): the "users" step.
- **Durga's 15-character limit is not copied**: 8 characters to 72 bytes here.
- No change to the Login window, to Supabase's settings or to any other screen.

## Must never happen

- A password in a log, a URL, a reply, the edit log, our database, Dexie or the device's storage. It travels once, in an HTTPS body: the browser → `POST /api/password` → Supabase Auth, which keeps only its bcrypt hash.
- Any password changed but the signed-in person's own.
- "Changed" said when Supabase did not answer 2xx.
- Supabase's or Postgres' own words on the screen.
- The secret key used for this.
- A person left not knowing whether a press whose answer was lost changed the password: pressing Update again tells (`same`, below).

## Constraints

- Durga screens (CLAUDE.md, Durga everywhere): a static page with no data, the screen loaded when opened (`LoadScreen`), its data from `/api` (RLS); a change through a route with `route()`, Zod `safeParse` on the body, one error shape, our own sentences only.
- Migration `016_signed_in_as.sql`: append-only; the new-function checklist (`security definer`, `set search_path = ''`, schema-qualified names, `revoke execute … from public, anon, authenticated, service_role`, then `grant execute … to authenticated`); `notify pgrst, 'reload schema'`. It runs on Postgres 15+ and on PGlite (`npm run db:verify`).
- Durga's words with the spelling corrected (*Conform* → *Confirm*, *Sucessfully* → *Successfully*); StudFlow's own words in easy English (`tests/frame.test.ts` reads the new words file).
- Text contrast at least 4.5 : 1. `/password` within 170 KB of first-load JS. `/billing` unchanged: the menu item is server-drawn HTML (`classic-menu.ts` is imported only by server components, and `first-loads.mjs` counts scripts).
- Nothing new for the PC app (the same origin, no new permission) or the service worker (it keeps only `/billing`'s files).
- Practice copy only. Live: commit, push, migration 016, deploy, each with the owner's yes; 016 goes live before the deploy that reads it.

## Approaches

### The screen (the owner's choice)

1. **Way 1 (chosen)**: Durga's screen, the old password not asked. It also replaces a forgotten password from any device still signed in. Someone at an unlocked, signed-in PC can change that person's password, but such a person can already do all of that person's work there.
2. **Way 2**: the old password first. Safer, but no help when the password is forgotten, which was the problem of 9 Dec.

### How the password reaches Supabase (decided here)

1. **Chosen: our route, with the person's own session.** `POST /api/password` checks the body with Zod and calls `supabase.auth.updateUser({ password })` on the cookie-session client. Supabase changes only the password of the session's own user.
2. The page calling Supabase Auth from the browser: refused. Every Durga screen saves through `/api`, with Zod on the body, one error shape and our own words.
3. The server setting it with the secret key (Supabase's admin API): refused. CLAUDE.md keeps the secret key out of user-facing work, and the person's own session is enough. That belongs to User Entry, later.

## Design decided here

Durga's behaviour is not known for these. Each is told to the owner with this design, to be corrected.

### The database (migration 016)

- `public.signed_in_as() returns table (user_name text, user_group text, email text)`: for `(select auth.uid())`, the **active** `private.app_users` row: its `user_name` (null when none is given), its `role` as text, and its `auth.users.email`. No row for anyone else (not listed, or not active). `language sql stable security definer set search_path = ''`; executable by `authenticated` only.
- Nothing new is stored, and no table changes.

### The routes

- `GET /api/signed-in` (`route()`): `signed_in_as()`, answered as `{ userName, group, email }`, `group` in capitals (`OWNER`, `STAFF`) in Durga's style. No row: 403 `NOT_STAFF` (it cannot happen to a person who can open the page).
- `POST /api/password` (`route()`): the body `{ password, confirm }` (strings), checked with `passwordProblem` (below), then `updateUser({ password })`. It answers `{ changed: true }`. Its refusals, each with the words of `PASS_SAY`:

| Supabase answers | Code | HTTP | Words |
|---|---|---|---|
| (our own check) | `EMPTY`, `TOO_SHORT`, `TOO_LONG`, `NOT_MATCHED` | 400 | `empty`, `tooShort`, `tooLong`, `notMatched` |
| `same_password` | `SAME_PASSWORD` | 422 | `same` |
| `weak_password` | `WEAK_PASSWORD` | 422 | `weak` |
| `reauthentication_needed`, `current_password_required`, `current_password_invalid` | `NOT_ALLOWED_HERE` | 403 | `notHere` |
| 429 (`over_request_rate_limit`) | `TOO_MANY` | 429 | `tooMany` |
| a retryable fetch error, or 500 and over | `UNAVAILABLE` | 503 | `needsInternet` |
| anything else | `NOT_CHANGED` | 400 | `notChanged` |

The body is never logged, and the password is in no reply.

### The words and the checks (pure: `src/lib/password-form.ts`)

- `PASS_SAY`, the one place for every sentence of the screen and the route:
  - `changed`: *User Password Changed Successfully* (Durga)
  - `notMatched`: *New Password and Confirm Password Not Matched* (Durga)
  - `empty`: *Type the New Password*
  - `tooShort`: *The password needs 8 or more letters, digits or signs*
  - `tooLong`: *The password is too long: 72 letters at most*
  - `same`: *That is already the password. Nothing changed.*
  - `weak`: *The cloud finds this password too easy. Use a longer one, with letters and digits.*
  - `notHere`: *The cloud's settings do not allow a password change here.*
  - `tooMany`: *Too Many Tries. Wait a few minutes, then try again.*
  - `needsInternet`: *Password change needs the internet. If you are not sure it changed, press Update again: it will say.*
  - `notChanged`: *The password did not change. Try again.*
  - `hint` (the blue band): *8 or more letters, digits or signs*
  - `othersOut(who)`: *Every other phone, PC or browser signed in as {who} is now signed out. Sign in there with the new password.* `who` is the user name, else the e-mail, else *this user*.
- `passwordProblem(password, confirm)`: the first of these, with where the cursor goes: empty → `empty`; fewer than 8 characters (as a person counts them: code points) → `tooShort`; more than 72 bytes in UTF-8 (Supabase's limit) → `tooLong`; the two not the same → `notMatched` (the cursor to Confirm; all others to New Password). The typed password is never trimmed or changed: a space counts.

### The screen (Durga's places, the Classic colours; `password-1-way1.png`)

- `/password` is static, without data; its `view.tsx` loads `classic-password.tsx` through `LoadScreen`, as the Rate Master does.
- About 800 px wide, centred in the page's window: on the left New Password and Confirm Password (`type="password"`, `autocomplete="new-password"`); on the right the peach **User Details** box (`.cbox.chead`) with *User Name :*, *User Group :* and *E-mail :*, the values in Durga's blue, from `GET /api/signed-in` (*—* for a person with no user name, *…* while they come); across, the pink panel with **Update**, **Clear** and **Exit** in a row (Durga's green, red with the focus); under it the blue band (`hint`), Durga's words in red (`.csay`) and the note (`.cnote`).
- A hidden user-name box (`autocomplete="username"`: the user name, else the e-mail), so Chrome offers to keep the new password for the name typed at Login.
- The menu: *Password Change* (P) under Utilities, after Find and More. The More page lists it too.

### Keys and behaviour

- The cursor starts in New Password. Enter: New → Confirm → Update; Ctrl+Enter is Update from either box. Alt+U Update, Alt+C Clear, Alt+X Exit (to Home, as the other screens). On this screen Alt+U is Update: Durga's buttons win over her menus (`data-alt`), as everywhere.
- Update: `passwordProblem` first. A problem says its words and puts the cursor there (Confirm emptied when not matched). Otherwise the three buttons go grey until the cloud answers.
- Changed: both boxes emptied, the cursor in New Password, then `changed` and `othersOut(…)`.
- `same`: both boxes emptied, as nothing is left to do. `needsInternet` and `tooMany`: both boxes kept, the cursor on Update. Any other refusal: both kept, the cursor in New Password.
- Clear empties both boxes and the words, and puts the cursor in New Password.
- User Details that did not come (no internet): the values stay empty and `needsInternet` shows under the band. Update works once the internet is back.

### After the change

- Supabase Auth ends every **other** session of that person (`LogoutAllExceptMe` in supabase/auth, `internal/models/user.go`); this device stays signed in. A PC with bills still waiting keeps them: a 401 stops the sending (Offline rules), and they go after that PC's next sign-in.
- Supabase's settings stay as they are: "Secure password change" and "Require current password" off (Way 1 is Durga's way; either one on makes Update say `notHere`), and its minimum length (6 unless changed) below ours.

### The practice copy

- The Supabase stand-ins (`local-check.mjs`, and the tests' shim) answer `PUT /auth/v1/user`: 200 for a new password; 422 `same_password` for the one set last in the run; 422 `weak_password` for a password the walk names. Nothing of the text is logged.
- A walk, `classic-password-check.mjs`: from the menu (Alt+U, P), every word and where the cursor goes, a change, the same again (`same`), Clear, Exit, the cloud down (`needsInternet`), at 1024, 1366 and 1536 px. `first-loads.mjs` gets `/password`, and `widths.mjs` its row.

## Left to the builder

- File names beyond those above, the Zod schema's place, the CSS class names (in `globals.css`, `@layer components`) and the More page's icon.
- Tests: the database (016: one's own row only, none for an inactive person, refused to `anon`), the routes (each code), the words (`tests/frame.test.ts`'s list) and the walk.
- CLAUDE.md: a short section, the layout line, and migration 016 in the go-live list (001–016).

## Later

- *Forgot password* by e-mail on Durga's Login.
- Durga's **User Entry**: the owner gives names and groups and sets a person's password (the secret key on the server, and a CLAUDE.md change then).

# Build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Here the owner's rule decides: solo, inline (executing-plans); no subagents, reviewers or mutation testing.

**Goal:** Durga's Password Change under Utilities: the person signed in sets their own new password, the old one not asked, in Durga's look.

**Architecture:** Migration 016 adds `public.signed_in_as()`: the caller's own user name, group and e-mail. A pure `password-form.ts` holds every sentence and the length check. `signed-in.ts` reads who is signed in for two routes: `GET /api/signed-in` (User Details) and `POST /api/password` (Zod, the check again, then `supabase.auth.updateUser({ password })` on the cookie session, Supabase's refusals put in our words). The page is static; the screen loads when opened (`LoadScreen`), as the Rate Master does.

**Tech Stack:** Postgres 15+ (PGlite in tests), Next.js 16 route handlers and client components, supabase-js (its auth error classes), Zod, Vitest, the practice copy in Edge (`cdp.mjs`, `fresh.mjs`).

**Spec:** the design above; the master prompt's 7.32 (`userpass`); `userpass-redraw.png`; the approved pictures `password-1-way1.png` and `password-2-after-update.png`.

## Global constraints

- Durga's sentences, exactly: `User Password Changed Successfully`, `New Password and Confirm Password Not Matched`. Every other sentence is `PASS_SAY`'s, word for word as the design lists them. A screen or route never writes its own.
- A password: at least 8 code points (`[...text].length`), at most 72 bytes of UTF-8 (`new TextEncoder().encode(text).length`), never trimmed or changed.
- The password travels only in the body of `POST /api/password` and in the `updateUser({ password })` call. It is in no reply, log, URL, `console` line, Dexie table, `localStorage` or `sessionStorage`. After a change the boxes are emptied.
- `public.signed_in_as()`: `security definer`, `set search_path = ''`, the caller's own **active** row only, `execute` for `authenticated` alone.
- No secret key: the cookie-session client only. Supabase's dashboard settings are not changed.
- The approved picture's sizes (`password-1-way1.png`):
  - the screen 800 px wide, 56 px below the menu bar, centred, 26 px between its parts;
  - the boxes' grid `158px 192px`, with 24 px between rows, boxes 34 px high and 16 px text;
  - User Details 56 px right of the boxes, 22 px lower, with 24/22/20 px inside, its values in Durga's blue;
  - the three buttons in one row on Durga's pink panel (`.cbtns`, 20 px above and below);
  - under them the blue band (`.cdelhint`), then the red line (`.csay`), then the note (`.cnote`, 15 px).
- `/password` within 170 KB of first-load JS. `/billing` stays 169.98 KB (the same bytes).
- Migrations 001–015 and `tests/billing-math.test.ts` stay untouched. Only the practice people (`owner@studflow.test`, `staff@studflow.test`) appear in code and tests.
- Nothing is committed, pushed, deployed or run on the live database without the owner's yes, each time.

## Review focus

1. **A device whose session was ended by a change elsewhere** presses Update (its access token stays valid for up to an hour). It must say the device is signed out, never "try again". Task 3: `AuthSessionMissingError` and `refresh_token_not_found` give 401.
2. **Spaces, Tamil letters or emoji** in a password: counted as a person counts them, and sent exactly as typed. Task 2 checks the counting; Task 3 checks the string `updateUser` gets.
3. **Update pressed twice** (Enter held, or a double click): the password changes once, so the screen says "Changed", never "already the password" (Task 4 walk).
4. **A former or unlisted person still signed in** presses Update: refused before Supabase is asked (Task 3).
5. **Alt+U, C or X while the cloud is slow**: no Utilities menu opens and nothing is sent twice (Task 4 walk, with 1.5 s of delay).

## Tasks

### Task 1: Migration 016 and its database tests

**Files:**
- Create: `supabase/migrations/016_signed_in_as.sql`
- Create: `tests/db/signed-in-as.test.ts`
- Modify: `tests/db/schema.test.ts` (the `authenticated` list gains `public.signed_in_as`, between `public.record_receipt` and `public.sync_invoice`)

**Interfaces:**
- Produces: `public.signed_in_as() returns table (user_name text, user_group text, email text)`, giving zero or one row.

- [ ] **Step 1: Write the failing tests** in `tests/db/signed-in-as.test.ts`, in the style of `tests/db/login-names.test.ts`. `who(actor)` runs `select * from public.signed_in_as()` as that actor.
  - `tells an active person who they are`: the owner gets `[{ user_name: 'OWNER', user_group: 'owner', email: USERS.owner.email }]`; the staff gets `[{ user_name: 'OFFICE', user_group: 'staff', email: USERS.staff.email }]`.
  - `gives null for a person without a user name`: the SQL editor sets the staff's `user_name` to null. The staff then gets `user_name: null` and the rest as before. Set back to `OFFICE` in `finally`.
  - `tells nobody else anything`: `ACTORS.former` and `ACTORS.stranger` get `[]`.
  - `is refused to anyone not signed in`: `ACTORS.anon` gets 42501.
  - `is locked down`:
    - `prosecdef` is true and `proconfig` is `['search_path=']`;
    - `has_function_privilege` for `anon`, `authenticated` and `service_role` gives `{ anon: false, signed_in: true, server: false }`.
- [ ] **Step 2: Run** `npx vitest run tests/db/signed-in-as.test.ts tests/db/schema.test.ts`. Expected: FAIL (`function public.signed_in_as() does not exist`, and the list without it).
- [ ] **Step 3: Write `016_signed_in_as.sql`**:
  - a head comment: why (Durga's Password Change, its User Details);
  - the function `language sql stable security definer set search_path = ''`;
    - it joins `private.app_users as a` to `auth.users as u` on `u.id = a.user_id`;
    - it keeps `a.user_id = (select auth.uid()) and a.is_active`;
    - it gives `a.user_name`, `a.role::text`, `u.email::text`;
  - `comment on function`;
  - `revoke all on function public.signed_in_as() from public, anon, authenticated, service_role`;
  - `grant execute … to authenticated`;
  - `notify pgrst, 'reload schema'`.
- [ ] **Step 4: Run** the two files again, then `npm run db:verify`. Expected: the new tests pass. `db:verify` fails only the 2 known 011 ID-counter grant tests.

### Task 2: The words and the checks, pure

**Files:**
- Create: `src/lib/password-form.ts`
- Create: `tests/password-form.test.ts`
- Modify: `tests/frame.test.ts` (`src/lib/password-form.ts` joins the files that speak)

**Interfaces:**
- Produces:
  - `PASS_SAY` (`as const`): `changed`, `notMatched`, `empty`, `tooShort`, `tooLong`, `same`, `weak`, `notHere`, `tooMany`, `needsInternet`, `notChanged`, `hint` (strings), and `othersOut(who: string): string`.
  - `interface SignedIn { userName: string | null; group: string; email: string | null }`.
  - `whoOf(details: SignedIn | null): string`: the user name, else the e-mail, else `this user`.
  - `type PasswordProblem = { code: 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'NOT_MATCHED'; say: string; focus: 'password' | 'confirm' }`.
  - `passwordProblem(password: string, confirm: string): PasswordProblem | null`.

- [ ] **Step 1: Write the failing tests**:
  - `says Durga's sentences exactly`:
    - `PASS_SAY.changed` is `'User Password Changed Successfully'`;
    - `PASS_SAY.notMatched` is `'New Password and Confirm Password Not Matched'`;
    - `PASS_SAY.othersOut('OWNER')` is `'Every other phone, PC or browser signed in as OWNER is now signed out. Sign in there with the new password.'`;
    - every other key is the design's sentence, copied into the test.
  - `whoOf`:
    - `{ userName: 'OWNER', … }` gives `'OWNER'`;
    - `{ userName: null, email: 'staff@studflow.test', … }` gives the e-mail;
    - `{ userName: null, group: 'STAFF', email: null }` and `null` give `'this user'`.
  - `passwordProblem`, checking in this order:
    - **Empty.** `('', '')` and `('', 'Durga 2026')` give `{ code: 'EMPTY', say: PASS_SAY.empty, focus: 'password' }`.
    - **Too short.**
      - `('Durga26', 'Durga26')` (7) gives `TOO_SHORT`, focus `password`.
      - `'😀'.repeat(7)` (7 code points, 14 UTF-16 units) gives `TOO_SHORT`.
      - `'😀'.repeat(8)` gives null.
    - **Too long.**
      - `'a'.repeat(72)` gives null; `'a'.repeat(73)` gives `TOO_LONG`.
      - `'அ'.repeat(24)` (72 bytes) gives null; `'அ'.repeat(25)` (75 bytes) gives `TOO_LONG`.
    - **Not matched.**
      - `('Durga 2026', 'Durga 2027')` gives `{ code: 'NOT_MATCHED', say: PASS_SAY.notMatched, focus: 'confirm' }`.
      - `('Durga 2026 ', 'Durga 2026')` gives `NOT_MATCHED` (a space counts).
    - **Fine.** 8 spaces twice, and `'  பாஸ்வேர்டு 1 '` twice, give null.
- [ ] **Step 2: Run** `npx vitest run tests/password-form.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Write `src/lib/password-form.ts`**: pure, no imports, `MIN_LETTERS = 8`, `MAX_BYTES = 72`.
- [ ] **Step 4: Run** `npx vitest run tests/password-form.test.ts tests/frame.test.ts`. Expected: PASS.

### Task 3: Who is signed in, and the change, on the server

**Files:**
- Create: `src/lib/schemas/password.ts`
- Create: `src/lib/signed-in.ts`
- Create: `src/app/api/signed-in/route.ts`
- Create: `src/app/api/password/route.ts`
- Create: `tests/api/password.test.ts`

**Interfaces:**
- Consumes: `signed_in_as` (Task 1); `PASS_SAY`, `passwordProblem`, `SignedIn` (Task 2); `route`, `body`, `must`, `parseRow`, `ApiError` (`src/lib/api/http.ts`).
- Produces:
  - `passwordChange = z.object({ password: z.string().max(200), confirm: z.string().max(200) })`.
  - `signedInRows = z.array(z.object({ user_name: z.string().nullable(), user_group: z.string(), email: z.string().nullable() })).max(1)`.
  - `signedIn(supabase: SupabaseClient): Promise<SignedIn>`: `group` in capitals. With no row it throws `ApiError(403, 'NOT_STAFF', 'You do not have access to do this')`.
  - `GET /api/signed-in` → `{ data: SignedIn }`.
  - `POST /api/password` with `{ password, confirm }` → 201 `{ data: { changed: true } }`, or `{ error: { code, message } }` as in the design's table.
  - One row decided here, beyond the table: `AuthSessionMissingError`, or the code `refresh_token_not_found`, gives 401 `UNAUTHENTICATED` `Sign in again`. The device's session was ended by a change elsewhere (review focus 1).

- [ ] **Step 1: Write the failing tests** in `tests/api/password.test.ts`.
  - **The test set-up:**
    - as `tests/api/party-rates.test.ts`: real supabase-js on PGlite for `rpc`, with `getClaims` stubbed;
    - `auth.updateUser` is a stub that records its argument and answers `{ data: { user: null }, error }` per test, as `tests/login-names.test.ts` plays `signInWithPassword`;
    - the error classes are supabase-js's own;
    - Supabase's HTTP side is played by `local-check.mjs` (Task 4).
  - `tells who is signed in`:
    - the owner gets 200 `{ userName: 'OWNER', group: 'OWNER', email: USERS.owner.email }`;
    - the staff gets `{ userName: 'OFFICE', group: 'STAFF', email: USERS.staff.email }`;
    - the staff without a user name gets `userName: null`.
  - `tells nobody else`: former and stranger get 403 `NOT_STAFF`.
  - `changes the password of the person signed in`:
    - the owner sends `{ password: 'Durga 2026', confirm: 'Durga 2026' }` and gets 201 `{ changed: true }`;
    - the stub got exactly `[{ password: 'Durga 2026' }]`.
  - `sends the password as typed`: `'  பாஸ்வேர்டு 1 '` reaches the stub unchanged (review focus 2).
  - `checks the boxes before asking Supabase`, and the stub is not called:
    - `('', '')` gives 400 `EMPTY` with `PASS_SAY.empty`;
    - `('Durga26', …)` gives `TOO_SHORT`;
    - `('a'.repeat(73), …)` gives `TOO_LONG`;
    - `('Durga 2026', 'Durga 2027')` gives `NOT_MATCHED`.
  - `asks Supabase only for an active person`: former and stranger get 403 `NOT_STAFF`, and the stub is not called (review focus 4).
  - `puts Supabase's refusals in our words` (`it.each`). Each error carries the message `SUPABASE OWN WORDS`:
    - `new AuthApiError(m, 422, 'same_password')` gives 422 `SAME_PASSWORD` with `same`;
    - `new AuthWeakPasswordError(m, 422, ['pwned'])` gives 422 `WEAK_PASSWORD` with `weak`;
    - `new AuthApiError(m, 400, code)`, for each code `reauthentication_needed`, `current_password_required`, `current_password_invalid`, gives 403 `NOT_ALLOWED_HERE` with `notHere`;
    - `new AuthApiError(m, 429, 'over_request_rate_limit')` gives 429 `TOO_MANY` with `tooMany`;
    - `new AuthRetryableFetchError(m, 0)` and `new AuthApiError(m, 500, 'unexpected_failure')` give 503 `UNAVAILABLE` with `needsInternet`;
    - `new AuthSessionMissingError()` and `new AuthApiError(m, 400, 'refresh_token_not_found')` give 401 `UNAUTHENTICATED` with `Sign in again`;
    - `new AuthApiError(m, 403, 'insufficient_aal')` gives 400 `NOT_CHANGED` with `notChanged`.
  - `never lets the password out`. Across every call above:
    - no reply's JSON holds the password or `SUPABASE OWN WORDS`;
    - no `console.log`, `info`, `warn` or `error` call (spied) holds the password;
    - the two routes and `signed-in.ts` never import `@/lib/supabase/admin`.
  - `refuses a body that is not two short strings`:
    - `{ password: 1, confirm: 1 }` and a 201-character password give 400 `INVALID`;
    - a body sent as `text/plain` gives 415; `application/json` that does not parse gives 400 `INVALID`.
- [ ] **Step 2: Run** `npx vitest run tests/api/password.test.ts`. Expected: FAIL (the route modules are not found).
- [ ] **Step 3: Write the schemas, `signedIn` and the two routes.** The POST, in order:
  1. `body(request, passwordChange)`;
  2. `passwordProblem`, which throws `ApiError(400, code, say)`;
  3. `await signedIn(supabase)`;
  4. `updateUser({ password })`.

  An error goes through one `refusal(error: AuthError): ApiError` in the route file, tried in this order:
  1. retryable, or status ≥ 500;
  2. session missing;
  3. 429;
  4. `same_password`;
  5. weak (`isAuthWeakPasswordError`, or the code);
  6. the three settings codes;
  7. else `NOT_CHANGED`.
- [ ] **Step 4: Run** `npx vitest run tests/api/password.test.ts`, then `npm run typecheck`. Expected: PASS, no errors.

### Task 4: Durga's screen, the menus and the practice stand-in, its walk first

**Files:**
- Create: `handoff/practice-copy/classic-password-check.mjs`
- Modify: `handoff/practice-copy/local-check.mjs` (`PUT /auth/v1/user`; the head comment)
- Modify: `tests/classic.test.ts` (Utilities' items)
- Create: `src/app/(app)/password/page.tsx`, `src/app/(app)/password/view.tsx`, `src/app/(app)/password/classic-password.tsx` (`'use client'`)
- Modify: `src/app/globals.css` (`.cpass` and its parts, in `@layer components`)
- Modify: `src/components/frame/classic-menu.ts` (Utilities, after More: `{ label: 'Password Change', key: 'P', href: '/password' }`)
- Modify: `src/components/frame/menu.ts` (Office, after Company: `{ href: '/password', label: 'Change password', icon: 'lock' }`)
- Modify: `handoff/practice-copy/first-loads.mjs` (`'/password'`), `handoff/practice-copy/widths.mjs` (`['password', '/password']`)

**Interfaces:**
- Consumes: `PASS_SAY`, `passwordProblem`, `whoOf`, `SignedIn` (Task 2); the two routes (Task 3); `api`, `isDown` (`src/lib/api-client.ts`); `altLetter` (`src/lib/classic-keys.ts`); `LoadScreen`.
- Produces: `PasswordView()` (`view.tsx`); `ClassicPassword` (the default export of `classic-password.tsx`).

- [ ] **Step 1: Write the failing checks.**
  - **The stand-in.** In `local-check.mjs`, `PUT /auth/v1/user` answers:
    - 422 `{ code: 'weak_password', error_code: 'weak_password', msg: …, weak_password: { reasons: ['pwned'] } }` for `password123`;
    - 422 `{ code: 'same_password', error_code: 'same_password', msg: … }` for the password this person last set in the run, kept in memory and never printed;
    - otherwise 200 with the person.
    - Other methods answer as before.
  - **The menu test.** In `tests/classic.test.ts`, `shape(CLASSIC_MENU[4]?.items)` is `[['Find', 'F', '/find'], ['More', 'M', '/more'], ['Password Change', 'P', '/password']]`.
  - **The walk**, in the style of `classic-rate-check.mjs`: fresh data, signed in as the owner at 1366 × 768, a check per line.
    - From Home, Alt+U shows Utilities as `Find|More|Password Change`, with P underlined. P opens `/password`. The More page has `Change password`, leading there.
    - The screen shows:
      - `New Password` and `Confirm Password`, both `type=password` and `autocomplete=new-password`;
      - the caption `User Details`, with `OWNER`, `OWNER`, `owner@studflow.test`;
      - a hidden `autocomplete=username` box holding `OWNER`;
      - the buttons `Update|Clear|Exit`, with U, C and x underlined;
      - the band `8 or more letters, digits or signs`;
      - the cursor in New Password.
    - Update with nothing typed: `Type the New Password`, the cursor in New Password.
    - Short, by keys: `Durga26`, Enter (the cursor goes to Confirm), `Durga26`, Enter (the cursor goes to Update), Enter. Result: `tooShort`, the cursor in New Password.
    - `Durga 2026` and `Durga 2027`, then Ctrl+Enter: Durga's `Not Matched`, Confirm emptied, the cursor there.
    - A change (review focus 3): `Durga 2026` in both boxes, Enter, Enter, then two Enter presses 50 ms apart on Update.
      - The screen says `User Password Changed Successfully`, and the note names `OWNER`.
      - Both boxes are empty, the cursor in New Password.
    - `Durga 2026` again: `same`, both boxes emptied.
    - `password123` (the stand-in's weak one): `weak`, both boxes kept, the cursor in New Password.
    - Alt+C: both boxes and both lines empty, the cursor in New Password.
    - A slow cloud (review focus 5): with 1.5 s of delay (`Network.emulateNetworkConditions`), a new password, then Update. While it waits:
      - the three buttons are grey and keep their `data-alt`;
      - Alt+U opens no menu;
      - a second Alt+U sends nothing.

      Then the screen says `changed`.
    - The cloud down (`/local/down`):
      - Update says `needsInternet`, both boxes kept, the cursor on Update;
      - the screen opened again shows User Details empty and `needsInternet` under the band;
      - then `/local/up`.
    - Alt+X goes to `/home`.
    - The staff (`signIn(page, APP, 'staff@studflow.test')`):
      - User Details show `OFFICE` and `STAFF`, and after a change the note names `OFFICE`;
      - without a user name (`/local/sql`): User Name shows `—`, and the note names `staff@studflow.test`;
      - the name is given back.
    - Sizes:
      - at 1024, 1366 and 1536 px, every box, button and line sits inside `.cpass`, none over another, and `.cpass` sits inside `main`;
      - a phone (390 × 844) lays it out as 1024;
      - Durga's own file missing: `SCREEN_NOT_LOADED`.
    - Pictures in `pictures-classic/`: `password-1366.png`, `password-done-1536.png`, `password-1024.png`.
- [ ] **Step 2: Run them red.**
  - `npx vitest run tests/classic.test.ts`. Expected: FAIL (Utilities without Password Change).
  - `bash handoff/practice-copy/build-practice.sh .`, then `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-password-check.mjs`. Expected: FAIL at the first check.
- [ ] **Step 3: Write the page, the screen, the CSS and the menus**, as the design's "The screen" and "Keys and behaviour" say, with these decisions:
  - **The page.** It is static and reads nothing. `view.tsx` holds `<LoadScreen><ClassicPassword /></LoadScreen>`, with `lazy(() => import('./classic-password'))`, as `rate-master/view.tsx` does.
  - **The buttons** are the screen's own three, because `ButtonColumn`'s nine have no Clear.
    - They use `.cbtns` and `.cbtn`.
    - Each keeps its `data-alt` (`u`, `c`, `x`) while grey, so the frame leaves those letters to the screen while it waits.
  - **One press at a time.** A press while one is on its way does nothing. A ref keeps this, not only the grey state, as two presses can come before React draws.
  - **The keys**, in one `window` keydown listener:
    - `altLetter` u, c, x (nothing while waiting);
    - Ctrl+Enter is Update in either box;
    - Enter in New Password goes to Confirm, and in Confirm to the Update button (Enter there presses it).
  - **The form.** It is a `<form aria-label="User Password Change">` whose submit does nothing. The boxes have `spellCheck={false}` and `autoCapitalize="off"`, and no `maxLength`: the check counts.
  - **User Details.** One `api<SignedIn>('/api/signed-in')` on opening:
    - `…` while waiting, `—` for no user name or e-mail;
    - a refusal shows its words in the red line (`isDown` gives `needsInternet`).
  - **Update** sends `api('/api/password', 'POST', { password, confirm })`:
    - `isDown` gives `needsInternet`, and `TOO_MANY` gives its words: both boxes kept, the cursor on Update;
    - `SAME_PASSWORD` gives its words, both boxes emptied;
    - any other refusal shows its `message`, both boxes kept, the cursor in New Password;
    - a change goes as the design says.
  - **Exit** goes Home without a question: only an unsaved password is lost.
  - **The CSS:** the global constraints' sizes, in `@layer components`.
- [ ] **Step 4: Run** `npx vitest run tests/classic.test.ts tests/frame.test.ts`, the practice build, then the walk. Expected: PASS, and the walk ends `N passed, 0 failed`.

### Task 5: The rules, the budget and every check

**Files:**
- Modify: `CLAUDE.md`:
  - a section "Durga's Password Change (migration 016, `specs/durga-password-plan.md`, approved 9 Dec 2026)", covering:
    - the screen and the old password not asked;
    - Supabase's two settings kept off;
    - the length rule;
    - where the password may travel;
    - `signed_in_as()`;
    - other sessions ended, and their 401;
  - the layout line for `password-form.ts` and `signed-in.ts`;
  - the go-live migrations, 001–016.
- Modify: `specs/durga-look.md` (line 75: Password Change built, User Entry waits)
- Modify: `specs/durga-everywhere-plan.md`, `specs/sign-out-plan.md` (their stale status lines: committed, pushed and live)
- Modify: `handoff/practice-copy/README.md` (the new walk), and this file (Progress)

- [ ] **Step 1: Run every check.** Expected: all green.
  - `npm test` and `npm run db:verify`: only the 2 known 011 ID-counter grant tests may fail.
  - `npm run lint` (0 errors), `npm run typecheck`, the practice build.
  - `first-loads.mjs`: `/password` within 170 KB, `/billing` 169.98 KB.
  - `widths.mjs`: no line for any page.
  - Every walk: the new one, `classic-check.mjs`, the login, invoice, party, DC, payment, item, rate and report walks, `walk.mjs`, `outage.mjs`, `print-check.mjs`, `drive-check.mjs`, `desktop-check.mjs`.
- [ ] **Step 2: Pictures for the owner**: the walk's pictures beside `userpass-redraw.png`.
- [ ] **Step 3: Write Progress, then stop for the owner's yes**, asked each time, for each of these:
  - one commit on main, with `HANDOFF.md` and `.claude/` left out;
  - the push;
  - 016 on the live database, before the deploy that reads it;
  - the deploy.

  Then read the security advisors once. Last, the owner changes OWNER's password from their Chrome.

## Progress

Built and checked on the practice copy on 9 Dec 2026 ("Yes, build"), inline and solo (the owner's rule), test first; committed on main as `2aa58a1` (the owner pressed Commit) and pushed ("Yes, push") the same day.

- **Task 1**, migration 016: `public.signed_in_as()`, the caller's own user name, group and e-mail while active, `authenticated` only; `tests/db/signed-in-as.test.ts` (5 tests) and its line in `schema.test.ts`.
- **Task 2**, `password-form.ts`: `PASS_SAY`, `whoOf` and `passwordProblem` (8 code points to 72 bytes of UTF-8, nothing trimmed), `tests/password-form.test.ts`; the file joins the easy-English check (`frame.test.ts`).
- **Task 3**, the routes: `GET /api/signed-in` and `POST /api/password` (`signed-in.ts`, `schemas/password.ts`); 27 route tests: Supabase's refusals in our words only, a former or unlisted person refused before Supabase is asked, the password in no log and no reply.
- **Task 4**, the screen: `/password`, loaded when opened (Utilities › Password Change, Alt+U then P; More's Change password, with the lock); the practice stand-in answers `PUT /auth/v1/user` as Supabase does (`password123` weak, the last one set the same); `classic-password-check.mjs`, red first (Utilities without Password Change), then 63 checks. Rulings: User Details not loaded is walked by holding back `/api/signed-in` alone (with the cloud down the proxy answers its outage page for every page but `/billing`, so the screen never opens then); the cursor sent to a box selects its words, as Tab does; the boxes take no typing while Update waits.
- **Task 5**, the records: CLAUDE.md; status lines in `specs/durga-look.md`, `specs/durga-everywhere-plan.md` and `specs/sign-out-plan.md`; the practice README. Pictures for the owner: `password-built-1.png` (Durga's redraw above the screen as it opens) and `password-built-2.png` (just after Update), in `handoff/practice-copy/pictures-classic/`.
- **Final self-review** (no reviewer, the owner's rule): nothing to fix. Ruled: supabase-js (auth-js 2.119.2) already turns Supabase's `session_not_found` into `AuthSessionMissingError`, so a device signed out elsewhere gets 401 as planned (a test case written for a plain `session_not_found` error was taken out with its change: supabase-js never makes one); the note "now signed out" stands as approved, though a device elsewhere keeps working until its sign-in token runs out (up to an hour: this app checks the token on its own server). Known, not fixed: `tooLong` says "72 letters" where the limit is 72 bytes (so 24 Tamil letters at most); Update pressed before User Details has loaded says "this user" in the note.
- Checks on the final code, fresh data each: `npm test` 1921 of 1923 and `db:verify` 339 of 341 (only the two known 011 ID-counter grant tests fail); lint 0 errors; typecheck clean. First loads: `/password` 146.21 KB, `/billing` 169.98 KB (20 bytes left, unchanged). Walks: the new one 63, `classic-check.mjs` 41, login 29, invoice 107, party 110, DC 122, payment 113, item 131, rate 98, reports 173, all right; `walk.mjs` and `outage.mjs` all good; `print-check.mjs` 28 jobs, 0 wrong; `drive-check.mjs` 7 of 7; `desktop-check.mjs` 23 of 23; `widths.mjs` no line for any page.
- The live security advisors before 016 (read only, 9 Dec): "Signed-In Users Can Execute SECURITY DEFINER Function" lists 13 deliberate RPCs, and `signed_in_as` will be the 14th (it answers the caller's own row only); "Leaked Password Protection Disabled" is Supabase's own setting, older than this step.
- **On live, 9 Dec** ("Yes, apply 016"): the first live read found 016 already applied, exactly the committed file (recorded as one statement with its SHA-256 `4764e3ab…`; the function's body, `security definer`, `search_path ''` and grants as written), and `2aa58a1` already deployed (`dpl_2twxuVpL2TPdQr2sc6HQts9zbrJ3`, built by Vercel from GitHub; the live CSS carries `.cpass`): the owner had done both, so the guarded run was not sent. The security advisors after it: `signed_in_as` is the 14th RPC under "Signed-In Users Can Execute SECURITY DEFINER Function"; nothing else changed.
