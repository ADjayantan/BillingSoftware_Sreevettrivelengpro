# Practice copy

The app against an in-memory database with every migration and made-up data, for looking at screens and walking through them in a real browser. Tools, not part of the app: lint leaves this folder out, and the pictures they write stay in its subfolders, which git ignores. Edge's own profiles go to `%TEMP%\studflow-practice` (`EDGE_DIR` to choose): in a deep project folder IndexedDB's paths pass Windows' 260 characters and the offline store cannot open, so a walk would test a browser that keeps nothing.

Nothing here can reach the live project: every name in the env files is set to empty, the build is searched for live values before it starts, and any connection that would leave the PC is refused (`only-local.mjs`).

Needs Windows, Node 24, Microsoft Edge and Git Bash. From the project folder:

1. `bash handoff/practice-copy/build-practice.sh .` builds with the practice address and every live setting blanked.
2. `node handoff/practice-copy/local-check.mjs` starts it on http://localhost:3100 with a database on port 54321. Any password signs in `owner@studflow.test`, or `staff@studflow.test` for the staff view.
3. `node handoff/practice-copy/fill.mjs` adds made-up customers, products and 16 bills, and payments on some of them (each non-cash one with its UTR).

Checks, each on fresh data (start `local-check.mjs` again and fill again, or let `fresh.mjs` do both: `node handoff/practice-copy/fresh.mjs . handoff/practice-copy/walk.mjs`):

- `walk.mjs`: the day's work by keyboard, 48 checks.
- `outage.mjs`: the cloud goes down while a bill is made, 13 checks.
- `widths.mjs [widths…]`: every page at each window width; says what is too wide, out of its box or cut.
- `first-loads.mjs`: the first load of seven pages (the bill screen, Money, a bill, Customers, Dispatch, Products, Home) against CLAUDE.md's 170 KB gzip; says which is OVER. Next 16's own build prints no sizes.
- `print-check.mjs`: 28 print jobs of A4 and A5 bills and challans, printed to PDF by Edge.
- `drive-check.mjs`: the Company page's Google Drive section (settings, not ready, connected by the button, Disconnect, staff), with pictures; 7 checks. Google itself is never reached.
- `desktop-check.mjs`: the PC app (`desktop/`, built with `npm run build` there): its window, links, permissions, straight printing (to PDF), the Excel download, the mic, a second start, no site to reach; 21 checks.
- `classic-check.mjs`: the Classic look's frame (Durga's menu bar and its Alt keys, the status bar, the switch; phones and print untouched); 33 checks.
- `classic-invoice-check.mjs`: the Classic invoice by keyboard alone: products, an item typed by hand, Durga's Delete key, double-click, Alt keys and questions, the same bill in both looks and in a half-screen window, every box inside its frame from 1024 to 1536 px, the whole bill on a 1366 × 768 screen, Classic's own file missing, the cloud down, a bill of 14 lakh; then a bill already made (step 2b): found by number and by party, read-only, edited and updated (the database checked), printed with its three copies, cancelled with a reason, and Find offline; 114 checks.
- `classic-party-check.mjs`: the Classic Party Master (step 3) by keyboard alone: a new party with the code the database gives, a Durga code typed by hand, a taken code refused, the same-phone question (asked again only about a number new to the party), Find by code, by name and from the list, Edit and Update, Delete with and without bills, Mem Mode DE-ACTIVE, every box inside its frame from 1024 to 1536 px; the bill's party list and Party Name box by code (no "Add as new customer" for a code that is taken); the same party in the new look, whose Save keeps the new fields; Classic's own file missing; Exit asking about a typed party; 117 checks.
- `classic-dc-check.mjs`: the Classic Delivery Challan (step 4): Find by number, party code, name and from the list; Edit and Update (a bad vehicle, a bad phone, No, Yes, nothing changed, an emptied box, Cancel, another PC's change kept); Delete opens the bill; Print opens the challan's three copies; New and Alt+N open a new bill; a cancelled bill's challan, also one cancelled while it is open; every box inside its frame from 1024 to 1536 px; a phone keeps "Send goods", and so does a PC that cannot load Classic's file; 124 checks.
- `classic-pay-check.mjs`: Durga's Payment Entry (step 5): a payment over the opening balance and a bill, the rest kept as advance; the number every way but cash needs; Save asked and answered; Advance Post onto a new bill and "No Advance Payment"; Find by number, by nothing and from the list; Delete with its reason, and the deleted payment found again; the same reference twice; another PC's payment while Save is asked; every box inside its frame from 1024 to 1536 px, at least three payments of the list seen whole, the page inside a 1280 × 768 window; a phone keeps "Money received" and takes money there, and so does a PC that cannot load Classic's file; 118 checks. It sets one party's opening balance itself, so run it on fresh data like the others.
- `classic-item-check.mjs`: Durga's Item Master (step 6): a stud by keyboard alone (the Stud tick by Space, the steel formula's weight and its 1000 NOS line, Enter to Save); an item without a size, whose description is needed; the same description asked about (No, then Yes and Yes); a code another item has, and a code like a Product ID; Find by Product ID, own code, name, several and nothing, and from the list; rates shown as 4.50; Update with nothing changed (nothing sent) and with a change; a measured weight and back to the formula; a size half typed; Status DE-ACTIVE (marked in the list, gone from the bill and from this PC's copy, found and set ACTIVE again); Delete with and without bills; every box inside its frame from 1024 to 1536 px, at least four items of the list seen whole, the page inside the window from 1280 × 768; a phone and a PC that cannot load Classic's file keep the Products page; Exit asking about a typed item; 135 checks.

A browser's own box (`confirm`, `alert`) stops the page until someone answers it. `cdp.mjs` answers No and adds it to the page's errors, so a check reports it instead of waiting for ever.

`fresh.mjs . --program <port> walk.mjs` (or `outage.mjs`) runs a walk inside the PC app: `ATTACH=<port>` makes `cdp.mjs` drive that program's page instead of starting Edge.

`APP` and `DB` (environment) point the scripts at another copy, for example `APP=http://localhost:3101 DB=http://127.0.0.1:54331`.
