# StudFlow: hand-over (29 Nov 2026)

For the next AI coding agent (including ChatGPT / Codex). `AGENTS.md` holds the rules every agent keeps; read `CLAUDE.md` and `PROJECT_BRIEF.md` first, then this.

## Active project & repository locations

- **Git Repository & Active Checkout:** `C:\Users\adjay\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\scratch-workspaces\1937366d-ab34-4443-b5a6-d3e3a2500b7f\0bf10faa-e26d-4ae1-ac44-8e46e57d875a\scratch-2026-11-23-6338a1` (always work in this exact folder; do not clone elsewhere or move it; never stage `.claude/`).
- **GitHub Remote (`origin/main`):** https://github.com/ADjayantan/BillingSoftware_Sreevettrivelengpro
- **GitHub Release (`v1.0.0`):** https://github.com/ADjayantan/BillingSoftware_Sreevettrivelengpro/releases/tag/v1.0.0 (`StudFlow-Setup.exe`, `studflow-1.0.0-full.nupkg`, `RELEASES` — also copied to `C:\Users\adjay\Downloads\genezenz\StudFlow-Desktop-Installer\`).
- **Owner's 120×120 Logos for Google OAuth Branding:** `C:\Users\adjay\Downloads\genezenz\SVEP-Gear-Logo-120x120.png` and `C:\Users\adjay\Downloads\genezenz\StudFlow-Logo-120x120.png`.

## Where it stands

- **Live Web App:** https://studflow-six.vercel.app runs commit `95f0c57` (deploy `dpl_4THtjgqaztXCxhK9AR8csfr8dTYh`, alias `studflow-six.vercel.app`).
- **Recent Commits on `main`:**
  - `95f0c57` — `feat: add Google Drive account switcher (select_account) and PC app disconnect button`
  - `3ea6a52` — `feat: add 1-click quotations, GSTR-1 auditor reports, and expenses & suppliers tracking`
  - `793937b` — `feat: add authenticated Windows PC app (.exe) download button after login`
  - `7ce4b7d` — `fix: update Drive PDF in place on bill edit and add HSN field to edit dialog`
  - `9aa2eeb` — `feat: add in-place bill editing and default packing/delivery charges to optional zero`
  - `845e3a5` — `fix: switch AI fill to gemini-3.5-flash-lite with 15s limit and built-in fallback`
- **Live Database (`studflow-production`, project ref `tbzakpfnvfxmhgumfqfq`):**
  - Migrations `001`–`011` are applied and recorded in `supabase_migrations.schema_migrations`:
    - `010_edit_bill.sql`: allows in-place editing of issued, uncancelled bills via `PUT /api/invoices/[id]` and `public.sync_invoice` (`edit_invoice_id`) while preserving `invoice_no`, `invoice_seq`, `fiscal_year`, `invoice_date`, `customer_id`, and `dc_no`; logs changes in `private.audit_log`, marks `private.book_changes`, and sets `drive_sync_pending = true`.
    - `011_quotes_gstr1_expenses.sql`: adds `public.quotes` (for quotations & 1-click conversion), `public.suppliers`, and `public.expenses` with RLS, `stamp_row`/`stamp_creator`, and `log_change` audit triggers.
  - `private.drive_link` is currently **empty** (`[]`).
  - `private.document_sequences` is currently **empty** (`[]`). Billing is refused until the INV and DC counters are opened.
- **How live is changed**, each time with the owner's explicit "yes":
  - A git push does not deploy automatically: the Vercel project is not connected to Git. Deploy with `npx vercel deploy --prod --yes` from a clean `git worktree add --detach <folder> <commit>` with `.vercel` copied in, so only committed files go up (no env files, no `node_modules`, no 148 MB Setup). Write logs outside that folder. Clean up the temporary worktree afterwards.
  - A migration: apply SQL inside one `do` block that executes it and inserts the exact SQL text into `supabase_migrations.schema_migrations` as version `NNN` with its name, matching `001`–`011`, then verify SHA-256 of `statements[1]`.
- **Completed & Live Features since 27 Nov:**
  1. **AI Quick Fill (`845e3a5`):** Switched to `gemini-3.5-flash-lite` with 15s limit and built-in fallback + `"Rs/kg:"` parser fix.
  2. **Edit Bill & Optional `₹0` Packing/Delivery (`9aa2eeb`, `7ce4b7d`):** Packing & delivery default to optional `₹0` on `/billing`; issued uncancelled bills can be edited in place (`<EditBill>` modal with `HSN/SAC` field) preserving original number, date, customer, and DC; Drive PDF updates in place via `PATCH` (`replaceExisting: true`).
  3. **Authenticated PC App Download (`793937b`):** `GET /api/desktop-installer` redirects signed-in active users (`401`/`403` for others) to GitHub Release `v1.0.0` `StudFlow-Setup.exe`; buttons added on `/home`, `/company#desktop-app`, and `/more`.
  4. **Quotations → 1-Click Bill (`3ea6a52`):** `/quotes`, `/api/quotes`, `/api/quotes/[id]`, `/api/quotes/[id]/convert` (idempotent conversion using `OFFLINE-${quote.id}`), plus WhatsApp quote sharing.
  5. **GSTR-1 & Auditor Reports (`3ea6a52`):** `/gstr1`, `src/lib/gstr1.ts`, `/api/gstr1?month=YYYY-MM&format=report|json|csv` covering B2B (Tables 4A/4B/6B), B2CS (Table 7), HSN/SAC (Table 12), and Document Series (Table 13), plus official GST Portal JSON & Auditor CSV exports.
  6. **Expenses & Suppliers (`3ea6a52`):** `/expenses`, `/api/suppliers`, `/api/expenses`, `/api/expenses/[id]` tracking raw material purchases (grade + kg), tools, power, wages, input GST (ITC), and unpaid supplier bill settlement.
  7. **Google Drive Account Switcher (`95f0c57`):** `/api/drive/connect?switch=1` passes `prompt=select_account consent` (`Switch Google account` button in Chrome/Edge on `/company#drive`) and shows `Disconnect` button inside the Electron PC app too.

## Waiting / Pending next

1. **Switch Google Drive to the new Gmail account (`private.drive_link` is currently empty):**
   - Earlier attempts on 29 Nov hit Google Cloud OAuth errors on project `627063785290`:
     - `Error 400: redirect_uri_mismatch` on `https://studflow-six.vercel.app/api/drive/callback` (only `http://127.0.0.1:53682/callback` was registered on the OAuth client).
     - `Error 403: access_denied` when using `127.0.0.1:53682/callback` because the OAuth consent screen was still in `"Testing"` and the new Gmail was not added to Test users (and Branding form was opened by the owner, who asked for the 120×120 logo — generated at `C:\Users\adjay\Downloads\genezenz\SVEP-Gear-Logo-120x120.png` and `StudFlow-Logo-120x120.png`).
   - Also note: the old Vercel production env still had `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN` and `GOOGLE_DRIVE_ROOT_FOLDER_ID` (from 24 Nov) because `vercel env rm` requires interactive `--confirm-name <VAR>` approval after explicit owner confirmation.
   - To complete the Drive switch:
     1. In Google Cloud Console (project `627063785290`, signed in as the project owner account): save **Branding**, add the new Gmail under **Audience → Test users** (or click **Publish app**), and add `https://studflow-six.vercel.app/api/drive/callback` under **Clients → Web client → Authorized redirect URIs**.
     2. Have the owner click **Switch Google account** at `https://studflow-six.vercel.app/company#drive` in Chrome or Edge (this stores the encrypted refresh token and folder ID in `private.drive_link`, which takes precedence over any env-var fallback). Optionally, remove the old 24 Nov `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN` / `GOOGLE_DRIVE_ROOT_FOLDER_ID` env vars on Vercel with owner approval (`--confirm-name`).
2. **Open INV & DC counters (`private.document_sequences` is currently empty):**
   - Ask the owner for the last paper invoice number and DC number (or `0` to start fresh from `0001`), then apply the opening SQL block from `specs/golive-runbook.md` Section 3 on `studflow-production` after explicit owner "yes".
3. **Real shop hardware checks (with owner):**
   - Real A4 and A5 test print on the physical shop printer from the PC app (Windows Virtual Printers verified via Electron in practice copy: `Microsoft Print to PDF`, `OneNote (Desktop)`).
   - Phone check and PC app setup verification on Appa's PC.
4. **Hosting plan decision:** Vercel Hobby forbids commercial use (Netlify Free or Vercel Pro not yet decided).
5. **Remaining roadmap parts (`specs/` / `HANDOFF.md` history):**
   - Customer page: statement, receipt for dues from before (`opening_balance`), UPI QR code.
   - Credit note.
   - Recurring bills, stock / inventory, e-way bill.

## Never

- Change `tests/billing-math.test.ts` or applied migrations (`001`–`011`).
- Read out, print, commit or paste a secret, token, or a real GSTIN, bank account, phone or address. `.env*` stays ignored. Do not open `.env.local` or `.env.production.local`: tests, lint and build need none of them.
- Run `npm run dev` or `next start` in this folder: both point at the live database (`next start` also at the real Drive). Use `handoff/practice-copy/`. Point Electron dev runs only at the practice copy.
- Commit, push, deploy, migrate or write the live database, or send Telegram messages, without the owner's explicit "yes", each time.
- Start review agents or mutation testing: the owner ruled them out.

## Working with the owner

- Reply in **simple Tanglish, short**. Not a software person: show pictures of real screens with made-up data first (using `handoff/practice-copy/`), build/deploy after the explicit `"yes"`.
- Software UI text, WhatsApp drafts, and Telegram messages must stay **easy English** (`tests/frame.test.ts` checks this).
- When a login, dashboard switch or key is needed: stop, give one short line with the exact click, wait for confirmation.

## Commands

`npm ci` · `npm test` · `npm run db:verify` · `npm run lint` · `npm run typecheck` · `npm run build`

`handoff/practice-copy/` (Windows, Node 24+, Edge/Electron): local in-memory database with blanked live settings and made-up data (`build-practice.sh`, `fresh.mjs`, `walk.mjs`, `outage.mjs`, `desktop-check.mjs`). See `handoff/practice-copy/README.md` and `desktop/README.md`.
