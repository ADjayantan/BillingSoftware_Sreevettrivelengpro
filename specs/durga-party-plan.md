# Step 3 of the Durga look: the Party Master, build plan

Status: **approved 2 Dec 2026 ("Yes, all recommended")** after two pictures of the proposed screen in the real Classic frame (a party found, K001; a new party saved, P001; practice names). Design: `specs/durga-look.md` (Party Master, open point 4). Durga's screen: the master prompt's section 7.3.

## The owner's answers

1. **Fields**: Durga's four boxes (Code / Name; Address Details; Contact Details; Registration Details) with today's fields, plus Durga's party code, mobile, e-mail, contact person with mobile, and GST date. Credit days, opening balance and SEZ (StudFlow's own) go in the green Registration box.
2. **Party code**: given by the database, the first letter of the name and 3 digits (K001); a person may type a party's Durga code instead, so staff keep the codes they know. Codes never repeat. A code typed in the bill's Party Name box finds the party; party lists show Code | Party Name.
3. **Address**: one Address box, as today; it prints on the bill exactly as typed. Durga's Post Office / Taluk / District / PIN boxes and India Post's PIN list: later, if wanted (open point 4 stays open).
4. **Left out**: Type (suppliers stay in Purchase Entry), Fax, Web Site, the GST website box.
5. **Names** stay as typed (bills print them so); lists show them in capitals.
6. **Delete** only a party with no bills (GST keeps every billed party); otherwise Mem Mode DE-ACTIVE. Same phone or mobile as another party: Durga's "This Phone or Mobile number already Found", and it asks before saving. Print is grey until the reports step.

## Constraints

- **Migration 012** is append-only and new; 001 to 011 are never edited. It runs on the practice copy and in `tests/db` first; **the live database changes only with the owner's own yes**, and the deploy comes after it, never before.
- A customer row saved by a version without the new fields keeps them: the routes write only the fields they are sent (`undefined` leaves a column alone, `null` clears it).
- The PC's copy of customers takes the new columns once (`SHAPE` raised in `master-cache.ts`); a code finds a party offline too.
- Durga's words, spelling corrected; StudFlow's own words easy English. Every file that speaks is in `tests/frame.test.ts`'s list.
- Phones and the new look keep working: the new-look Customers page shows and keeps the new fields; `walk.mjs`, `outage.mjs` and `classic-check.mjs` keep passing.

## Tasks

1. **Migration 012** (`supabase/migrations/012_party_master.sql`), tests first in `tests/db/party-master.test.ts`:
   - `customers.party_code text not null`, unique, `^[A-Z][A-Z0-9]{0,4}$`; a `before insert or update` trigger (`private.customers_party_code`) gives an empty code the next one for the name's first letter (A to Z, else P), under a per-letter advisory lock, and writes a typed one in capitals; an update without a code keeps the old one. Existing customers get theirs in the order they were made.
   - `mobile`, `contact_mobile` (the phone rule), `email` (at most 120, one @), `contact_person` (1 to 60), `gst_date` (only with a GSTIN).
   - `search_text` made again with the code and the mobile: `upper(party_code name phone mobile gstin)`.
2. **Schema, routes, reads, PC copy**: `customerInput` takes the new fields as optional; `customerRow` reads them (missing in an old copy: null); `CUSTOMER_COLUMNS`; `SHAPE.customers` 2; the offline search matches the code. A taken code answers "Party Code Already Found".
3. **Party form** (pure, tests first), `src/lib/party-form.ts`: the screen's state from a customer and back, the checks before Save (with Durga's words), and the same-phone check.
4. **The Classic Party Master** (`src/app/(app)/customers/classic-party.tsx`, lazy, on `/customers` where Classic shows): Durga's modes (Start, New, Find, Edit) and button column (Print grey: `openButtons(mode, { without })`), the four boxes, the party list with codes (more than the bill's 12), the questions. Durga's words: "Party Code Successfully Saved. And the Party Code is : K001", "Party Details are Modified Successfully", "Are you Sure Delete This Entry", "Party Code Deleted Successfully", "Party Code Already Found", "This Phone or Mobile number already Found".
5. **Codes elsewhere**: the bill's party list shows Code | Party Name; the new-look Customers form shows the code and the new fields.
6. **Checks**: unit and DB tests; `classic-party-check.mjs` in Edge (New with an automatic code, a typed Durga code, Find by code and by name, Edit and Update, the same-phone question, Delete with and without bills, a code typed in the bill); the walks; `/billing` size.

## Progress

5 Dec 2026: tasks 1 to 6 built and checked on the practice copy; not committed, and 012 is not on the live database. `classic-party-check.mjs` 117 of 117 in Edge; on the same build `classic-invoice-check` 114, `classic-check` 33, `walk` 42 and `outage` 13, all good. `/billing` first load 169.3 KB of 170: the next screen has 0.7 KB to spend, so what it adds to the bill loads lazily. The same day the owner saw five pictures of the built screen (practice names: a new party, a party found, the same-phone question, a code on the bill, the new-look form) with the choices and limits below, and answered "Sari, nalla irukku" (right, it is good).

StudFlow's own choices on the way (Durga's screen says nothing of them):

- **Same phone or mobile** is asked about a number new to the party: every number of a new party; on Update, only one it did not have. A number agreed to at Save is not asked about again at every Update (Mem Mode, say).
- **A party's code typed on a bill** puts that party first and offers no "Add 'K001' as new customer" (`Option.exact`); a name not found still offers it.
- **Keys**: Enter on an empty line leaves the Address (one Enter for an empty one); Enter on Opening Bal. goes to Save, and Enter there saves; Ctrl+Enter saves from any box. New, Cancel and Exit ask in Durga's box before a typed new party is dropped.
- **Find**: a code, or the only party found, opens; several fill the list; a code nobody has says "No party has this code".
- **The new-look form** reads the whole customer before it edits: the Customers list's rows (`customer_balances`, 008) lack the 012 fields, and saving from them would have cleared them.
- **Size**: `NO_PARTY_DETAILS` lives in `src/lib/party-details.ts`. Taken from `schemas/masters.ts`, it brought Zod into `/billing` (202.5 KB, budget 170). `tests/first-load.test.ts` now follows the static imports of the bill screen and its frame and refuses any value from `src/lib/schemas` or from zod.

Accepted limits: a switch of look while a new party is typed loses it; the new-look list shows no codes; a reply lost after the database saved a new party could make it twice (the same-phone question guards when a number was typed).

## Review focus

- 012 on a database in use: every customer gets a code, nothing else changes, and a version without the new fields can still save a customer.
- Two parties of the same letter saved at once never share a code.
- Saving from the new look, which may not send a new field, never clears it.
- A typed code that is taken, or badly formed, says so in Durga's words; it is never changed silently.
