# StudFlow: hand-over (9 Dec 2026)

For the next AI coding agent. `AGENTS.md` holds the rules every agent keeps; read `CLAUDE.md` and `PROJECT_BRIEF.md` first, then this.

## Where the code is

- GitHub: https://github.com/ADjayantan/BillingSoftware_Sreevettrivelengpro (default branch `main`). Since 9 Dec 2026 the work also continues in cloud sessions on the branch `main-lsup3r`.
- Never commit `.claude/` (local tool settings) or any `.env*` file.
- `StudFlow-Setup.exe` 1.0.0 is a GitHub release file (`v1.0.0`), not in git: a new build gets a new version and its own SHA-256 row in `desktop/README.md`.

## Where it stands

- **Live site** `studflow-six.vercel.app`: **Durga everywhere** (`f0a4b78`), deployed on 9 Dec 2026 (`specs/durga-everywhere-plan.md`, Progress). Durga's look on every device, phones included; her Sales Invoice, Party Master, Delivery Challan, Payment Entry, Item Master, Rate Master, eight reports and Login are all live.
- **Live database** `studflow-production`: migrations **001–015** applied and recorded in `supabase_migrations.schema_migrations` as versions `001`…`015`. The company account has the user name `OWNER`.
- **Built, committed and pushed, not live:** step 10, **Durga's Password Change** (`2aa58a1`, migration **016**, `specs/durga-password-plan.md`). Going live, each with the owner's own yes: run 016 on the live database **first**, then deploy. The owner needs this to set a known password for `OWNER` (nobody knew it after Durga everywhere went live, so the phone could not sign in).
- The order of the Durga screens and what each step decided: `specs/durga-look.md` and the `specs/durga-*-plan.md` files (each has a Progress section with its commit and deploy id).
- Checked for step 10 on 9 Dec (practice copy, inline and solo): `npm test`, `npm run db:verify`, lint, typecheck, build, every walk, `classic-password-check.mjs` 63 checks. `/billing` first load 169.98 KB of 170: only 20 bytes left, so anything new on `/billing` must load lazily or make room first.

## How live is changed (each time with the owner's yes)

- A push does not deploy: the Vercel project is not connected to Git. Deploy with `vercel deploy --prod --yes` from a clean `git worktree add --detach <folder> <commit>` with `.vercel/project.json` copied in, so only committed files go up (no env files, no `node_modules`, no Setup exe). Write logs outside that folder. Remove the worktree afterwards.
- A migration: run the file's text in one `do` block that executes it and inserts the same text into `supabase_migrations.schema_migrations` as version `NNN` with its name, as 001–015 are recorded (`apply_migration` would stamp a date version, and `supabase db push` would then run the file twice). Compare the SHA-256 of `statements[1]` with the file's, and read the security advisor before and after (016 adds `signed_in_as` as the 14th deliberate SECURITY DEFINER RPC).
- A migration that a deploy reads goes live **before** that deploy.

## Waiting, only when the owner says so

1. **Step 10 live:** 016 on the live database, then the deploy; then the owner sets the `OWNER` password on the PC and signs in on the phone (open an invoice, pinch to zoom).
2. **INV and DC counters** (last known empty, 29 Nov): the last numbers of the paper book (or 0), then `specs/golive-runbook.md` section 3 on live. Billing is refused until then.
3. **Google Drive** (last known 29 Nov: `private.drive_link` empty, copies going through the 24 Nov Vercel settings). The owner wanted to switch to a new Gmail. Needed first, in Google Cloud: the consent screen "In production" (or the Gmail added as a test user), and `https://studflow-six.vercel.app/api/drive/callback` as an authorized redirect URI of the Web client. Then **Switch Google account** on `/company#drive` in Chrome or Edge. Removing the old Vercel Drive settings needs the owner's yes.
4. **Hosting:** Vercel Hobby forbids a company's use. Netlify Free or Vercel Pro: not decided.
5. **Real hardware:** one A4 and one A5 print from the PC app on the shop printer; the PC app on Appa's PC; the owner's phone.
6. **Later parts:** Customer page (statement, receipt for dues from before, UPI QR), credit note, recurring bills, stock, e-way bill. Durga's data can come over from her database only when the owner asks (`specs/durga-look.md`, last section). Durga screens not built unless asked: `specs/durga-look.md`.

## Never

- Change `tests/billing-math.test.ts` or an applied migration (001–015; 016 too, once it is applied).
- Read out, print, commit or paste a secret, token, or a real GSTIN, bank account, phone or address. Do not open `.env.local` or `.env.production.local`: tests, lint and build need none of them.
- Copy Durga's real screenshots (real party and item names) into the repo, a test or a deployment.
- Run `npm run dev` or `next start` in a folder with the env files: both point at the live database (`next start` also at the real Drive). Use `handoff/practice-copy/`. Point the PC app's development run only at the practice copy.
- Commit, push, deploy, migrate or write the live database, or send Telegram messages, without the owner's yes, each time.
- Start review agents, subagents or mutation testing: the owner ruled them out.

## Working with the owner

- Reply in **simple Tanglish, short**. Not a software person: show pictures of real screens with made-up data first (the practice copy), build after the yes. Finish one part, verify it, report, stop.
- Every word the software says stays **easy English** (`tests/frame.test.ts`).
- When a login, dashboard switch or key is needed: stop, give one line with the exact click, wait for "done".

## Commands

`npm ci` · `npm test` · `npm run db:verify` · `npm run lint` · `npm run typecheck` · `npm run build`

`handoff/practice-copy/` (Windows, Node 24+, Edge / Electron): the app against an in-memory database, all live settings blanked, made-up data, and the walks (`fresh.mjs` runs one on fresh data; `first-loads.mjs`, `widths.mjs`). See its `README.md`. The PC app: `desktop/README.md`.
