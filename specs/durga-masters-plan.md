# Durga Part 3: Masters (`020_durga_masters.sql`)

**Local implementation, 13 Dec 2026.** Migration 020 and the matching build await release approval. Scope follows `handoff/antigravity/MASTER-PROMPT.md` Section 6, Part 3 and `handoff/antigravity/durga/DURGA.md` sections 7.3, 7.4, 7.5, 7.28, 7.30, and 7.34.

## What Durga has and what this builds

1. **Migration `020_durga_masters.sql`:**
   - **`public.pin_codes` (`pincodedir`)**: `pincode` (`^[1-9][0-9]{5}$`), `post_office`, `taluk`, `district`, `state_code`, generated `search_text`, unique `(pincode, post_office)`, normalized uppercase via trigger, `stamp_row` + `stamp_creator` + `log_change`, RLS gated by `private.is_staff()`.
   - **`public.item_groups` (`itgrpmaster`)**: `group_code` (`^[A-Z0-9]{1,5}$`, unique), `group_name`, `product_code` (`0..9` for `RAW MATERIAL` to `CAPITAL GOODS`), `hsn_sac`, `size_length`, `rate`, normalized uppercase via trigger, `stamp_row` + `stamp_creator` + `log_change`, RLS gated by `private.is_staff()`.
   - **`public.customers` extra fields**: `street_place`, `post_office`, `pincode`, `taluk`, `district`, `party_type` (`ALL`, `PURCHASE`, `SALES`, `SUB CONTRACT`, `MAINTENANCE`, `SERVICE`, `OTHERS`), `fax`, `website`, and updated `search_text` including PIN and district.
   - **`public.stud_items` extra fields**: `short_description`, `group_id` (indexed FK to `public.item_groups(id)`), `purchase_unit`, `stock_unit` (`NOS`, `KGS`, `MTS`, `SET`, `BOX`, `TONNE`, `GMS`, `MM`), `conversion_factor`, `location`, `opening_stock`, `stock_date`, `min_stock`, `max_stock`, `reorder_level`, `reorder_qty`, and updated `search_text` including `short_description` and `location`.

2. **Pin Code Master (`/pin-codes`) & Pin Code Report (`/reports/pin-code`):**
   - Menu: `Master › Pin Code Master` (`Alt+M`, then `C`) and `Master - Report › Pin Code Master` (`Alt+R`, then `C`).
   - Entry screen (`classic-pin-code.tsx`, `pin-code-form.ts`): Pincode, Post Office, Taluk, District, editable State suggestion, searchable bottom grid (`double-click` opens for Edit/Update/Delete), `Print` (`Alt+P`) opens Pin Code Report.
   - Report (`PIN CODE`, `POST OFFICE`, `TALUK`, `DISTRICT` range filters; Screen, Print, PDF).

3. **Party Master (`/customers`) updates:**
   - Address Details: `Street, Place Name`, `Post Office`, `PIN Code`, `Taluk`, `District`, `State`, `Type`. Keeps `customers.address` synchronized cleanly (`composePartyAddress`) for bills/Rule 46 while legacy rows show old `address` in `Street, Place Name` until edited.
   - Contact Details: adds `Fax No.` and `Web Site`.
   - Live PIN directory grid (`dgv_temp`) below Registration Details: filters `/api/pin-codes` as you type PIN/Post Office/Taluk/District; double-click or exact single 6-digit PIN auto-fills Post Office, Taluk, District, and State. Saving/updating a party with full PIN details also adds unknown `(pincode, post_office)` pairs to `public.pin_codes` within the customer transaction. The insert ignores an existing pair and leaves the directory unchanged. A shared PIN requires selecting the office.
   - `Print` (`Alt+P`) enabled on found parties, opening `/reports/party-master`.

4. **Item Master (`/stud-master`) & Group Master (`Alt+G`):**
   - Master → Groups → View / Add Items opens the selected group's item list. New keeps this group for each additional item. All groups share one set of unique manual codes. The 40-character limit and both formats from migration 019 stay in place. Previously used codes stay reserved after a rename or deletion.
   - Group Master (`group-master.tsx`, `group-form.ts`): modal dialog opened by `Group` (`Alt+G`) from Item Master; manages item groups with Durga's `0..9` product categories (`RAW MATERIAL` through `CAPITAL GOODS`) and returns updated groups on `Exit`.
   - Item Master (`classic-item.tsx`, `item-form.ts`): uses manually entered item codes (the former code builder is removed in migration 021) and adds `Short Description`, `Item Group` + `Group` (`Alt+G`), `Purchase Unit`, `Stk Unit`, `Convt`, `Location`, `Open Stock`, `Stock Date`, `Min Stock`, `Max Stock`, `Re-Order Level`, `Re-Order Qty`, `Print` (`Alt+P` → `/reports/item-master`), and an `Items` | `Groups` tab switcher on the bottom list.
   - Billing (`billing_unit`) remains `pcs` / `kg` only; new units/stock fields stay on the item master ready for Part 4 (Stock).

5. **Item Master Report (`/reports/item-master`) updates:**
   - Adds `LOCATION` to `Report For` (`locations` choice list) and renders the `Location` column on the report.

6. **Offline copy & Weekly backup:**
   - `SHAPE.customers = 3` and `SHAPE.stud_items = 3` in `src/lib/master-cache.ts` so devices refresh new columns once.
   - `weekly-backup` exports `pin_codes`, `item_groups`, and all new columns on `customers` and `stud_items`. Empty CSV files include generated search fields, even when no first row exists to supply the names.

## Verification and release

Use the isolated practice copy with fictional rows. The Masters walk in `handoff/practice-copy/masters-check.mjs` runs through `fresh.mjs`. It uses the existing local browser driver, checks the print action through a stub, and saves screenshots. The report API tests also check the PIN PDF. The longer Party and Item checks cover Enter, edit, delete protection, the cash counter and laptop widths. The weekly backup tests use a fake Drive.

The new build reads columns added by 020. Apply 020 before serving the new build. Verify the current migration history and backup before the approved database change. Keep old migrations and bill sequences intact. Follow the owner's separate approval steps in AGENTS.md. No production test invoices, outgoing alerts or Drive uploads are part of the practice check.
