# Step 6 of the Durga look: the Item Master, build plan

Status: **approved 6 Dec 2026 ("Way 1, all recommended")** after three pictures in the real Classic frame (practice items): Way 1, today's product fields in Durga's places; Way 2, Durga's Item Group (a migration) and its Group Master. Design: `specs/durga-look.md` (Item Master + Group Master row, open point 7). Durga's screens: the master prompt's sections 7.4 (Item Master), 7.5 (Group Master) and 7.6 (Rate Master).

**Goal:** Durga's Item Master on a Classic desktop: StudFlow's products found, typed, changed and deleted in Durga's places and words, with no change to the database or to how a bill uses a product.

**Architecture:** A lazy Classic screen on `/stud-master` (`classic-item.tsx`), switched in by a wrapper that takes the new-look page as its children, as Payment Entry's `MoneyView` does. It reads and writes through the routes the Products page uses (`/api/stud-items`, `/api/stud-items/[id]`). Its state is `product-form.ts`'s `ProductForm`; Durga's words and the checks before Save are a new pure `item-form.ts`.

**Tech stack:** Next.js 16 client components, Vitest, the practice copy in Edge (`cdp.mjs`).

## The owner's answers

1. **Way 1**: today's fields in Durga's layout. No migration, no item groups.
2. **Stock is left out**: Location, Open Stock, Stock Date, Min / Max, Re-Order, Purchase Unit, Stk Unit and Convt. It becomes its own step if the staff use Durga's stock (open point 7). Durga's "Enter Purchase Unit" and "Enter Storage Unit" never show.
3. **GST %** is always typed on the item: no group gives it.
4. **The list under the screen shows items**: Item Code | Description | HSN | GST % | Rate / Piece | Rate / Kg.
5. **An item on a bill is never deleted**: Delete refuses and says to choose Status DE-ACTIVE.
6. **Print** stays grey until the reports step. **Rate Master** is the next step.

## Design decided here

### The screen (picture `item-way1-1536.png`)

- **Top line**: Item Code, the item's own code (bold blue Verdana capitals, "Auto" when empty: the Product ID stands in), and Product ID (`.cinvno`: P0012; empty for a new item).
- **Item Details** (peach): HSN Code and GST %; Description, the whole width; Status ACTIVE / DE-ACTIVE.
- **Size and Rate Details** (green): Stud, "It is a stud (it has a size)"; Dia mm, Length mm, Thread, Grade; Kg / Piece with "Measured weight"; Rate / Piece, Rate / Kg; and "1000 NOS = 66.584464 KGS" while a weight is known. Kg / Piece shows the steel formula and is closed while a stud is not measured; it is typed for a measured stud and, optionally, for an item without a size. Beside it: "Steel formula", "Formula 0.066584" for a measured stud (to compare), or "If you know it". A found item shows its rates as Durga does, 4.50 and 68.00. Without the tick the four size boxes are closed and empty.
- **Foot**: "The Product ID is for typing; it never goes on a bill", and the say line.
- **Buttons**: Durga's modes as on the Party Master (Start: New, Find, Cancel, Exit; New: Save, Cancel, Exit; Find: Edit, Delete, Cancel, Exit; Edit: Update, Cancel, Exit), Print shown and always grey. The picture lit New and Find beside a found item; the Party Master does not, and the two masters work alike.
- **The item list**, under the screen: its own find box ("Find an item: ID, code, name or size", 150 ms after the last key), 50 items at a time with "More items", DE-ACTIVE marked, descriptions in capitals as the party list shows names. Item Code is `sku_code` (the Product ID when the item has no code of its own). Double-click or Enter opens an item. The screen fills the window as Payment Entry does, and the list scrolls inside it.
- **Keys**: Enter goes Item Code → HSN → GST % → Description → the Stud tick (Space ticks it) → Dia → Length → Thread → Grade → Kg / Piece (when it is open) → Rate / Piece → Rate / Kg → Save (or Update). Status and Measured weight are on Tab only. Ctrl+Enter saves from any box, Alt+N starts a new item, and a new item starts on Item Code.

### What it says

Durga's words, spelling corrected: "Are you Sure To Save this Entry", "Item Master Entry Saved", "Item Master Entry Not Modified", "Are you Sure To Delete this Entry", "Item Code Deleted Successfully", "Item Code Already Found", "Item Code Not Found", "This Item Description is already Found", "Empty Item Description not Accepted". A new item's save also names its ID, as the Party Master names a party's code: "Item Master Entry Saved. And the Product ID is : P0012". StudFlow's own, easy English: "This item is on bills, so it stays. Choose Status DE-ACTIVE to stop using it", "The Item Master needs the internet", "Type a Product ID, item code or name", "No item found", "Save it anyway?", "Clear this item? It has not been saved."

Durga's other Item Master sentences are about the Short Description and the units, which Way 1 does not have. "This Item Code is Not Found Click New Button" and "This Item Code is already Found" say what "Item Code Not Found" and "Item Code Already Found" say.

### Find, Save, Update, Delete

- **Find** turns Item Code into the find box (`#c-find`). Enter opens the item with that Product ID, else the one with that own code, else the only item found: "Found P0012 MS STUD M12 X 75. Press Edit to change it". This is the bill's order (`findRank`). Several items fill the list. None: "Item Code Not Found" for something typed like a code (no space, a digit), else "No item found". Find shows the item its search has just read; one picked from the list is read fresh from the cloud (`GET /api/stud-items/[id]`), as the list may be older than another PC's change.
- **Save** (and Update):
  1. `itemProblem`: the first box that is wrong, top to bottom, with its words; the cursor goes there.
  2. A description that is new, or changed since the item was opened, is looked for in the cloud. Another item with the same one (case and spaces ignored) asks "This Item Description is already Found: P0004 Hex Nut M12 GI. Save it anyway?" No puts the cursor on Description.
  3. "Are you Sure To Save this Entry".
  4. POST or PUT. A refusal says Durga's words where there are some (a taken code: "Item Code Already Found"), else the route's sentence, and puts the cursor on its box.
  5. The item is shown, the list read again, and the PC's copy kept (`keepProduct`, which drops a DE-ACTIVE item).
- **Update with nothing changed**: "Item Master Entry Not Modified". Nothing is sent, so the edit log gets no empty change, and the item is shown again. Figures are compared as numbers: a rate shown as 4.50 and typed as 4.5 is no change.
- **Delete**: "Are you Sure To Delete this Entry". Deleted: "Item Code Deleted Successfully", back to Start, `forgetProduct`. On a bill (409 `IN_USE`): the in-use sentence.

### What does not change

No migration. The routes, `schemas/masters.ts`, `data.ts`, `master-cache.ts`, `products.ts`, `product-form.ts`, `billing-math.ts`, `entry-mode.ts` and `api/http.ts` stay as they are. The new-look Products page stays as it is on phones and on PCs that are not Classic. A bill finds and fills products as today.

## Constraints

- `/billing` first load stays ≤ 170 KB (169.98 now). Nothing it loads may change, so all new code goes into new files. `tests/first-load.test.ts` and `first-loads.mjs` prove it. `/stud-master` stays ≤ 170 KB, with the Classic screen lazy.
- Client files import only types from `src/lib/schemas`, so no Zod reaches a first load. `item-form.ts` repeats the input rules it checks before Save; the route's `studItemInput` stays the last word.
- Classic speaks Durga's words, spelling corrected; StudFlow's own words are easy English. `item-form.ts` joins `tests/frame.test.ts`'s list of files that speak.
- Practice names only. Never edit migrations 001 to 013 or `tests/billing-math.test.ts`. Weights come only from `billing-math.ts` (`unitWeight`, `weightForPieces`).
- Commit, push and deploy each need their own yes. There is no database step this time.

## Tasks

1. **Durga's words and the checks, pure, tests first**: `src/lib/item-form.ts`, `tests/item-form.test.ts`, and the file added to `tests/frame.test.ts`'s list.
   - Produces:
     - `ITEM_SAY` (the sentences above).
     - `type ItemBox = 'code' | 'hsn' | 'gst' | 'name' | 'diameter' | 'length' | 'thread' | 'grade' | 'kg' | 'ratePiece' | 'rateKg'`.
     - `itemSaved(item: StudItem): string` and `itemFound(item: StudItem): string`.
     - `isBlankItem(form: ProductForm): boolean`.
     - `itemForm(item: StudItem): ProductForm`: `editProduct` with the rates as Durga shows them (4.50, 68.00).
     - `itemLookup(typed: string, found: readonly StudItem[]): { open: StudItem } | { list: string; say: string | null }`.
     - `itemProblem(form: ProductForm): { box: ItemBox; say: string } | null`.
     - `itemRefusal(reply: { code: string; message: string }): { box: ItemBox | null; say: string }`.
     - `unchanged(form: ProductForm, saved: StudItem): boolean`.
     - `nameToCheck(form: ProductForm, saved: StudItem | null): string | null`.
     - `sameNameItem(form: ProductForm, others: readonly StudItem[], saved: StudItem | null): StudItem | null` and `sameNameAsk(item: StudItem): string`.
     - `thousandLine(form: ProductForm): string | null`.
   - The tests pin:
     - **Durga's sentences**, as above.
     - **Saved and found**: `itemSaved` for product 12 is "Item Master Entry Saved. And the Product ID is : P0012".
     - **Find**: `itemLookup('12', …)` opens P0012 before an item whose own code is "12" or whose name holds "M12". An own code opens its item. One item found opens it; several give `{ list }`. None gives "Item Code Not Found" for "XY9", and "No item found" for "hex nut".
     - **The checks, in screen order**:
       - "MS 12" and "P0012" as codes are refused with the route's words.
       - HSN "73181" is refused: "HSN/SAC has 4, 6 or 8 digits".
       - An empty GST % says "Enter GST %".
       - An item without a size and without a description says "Empty Item Description not Accepted". A stud may have none: the bill then names its size.
       - A stud with Dia "0", or with no Grade, names that box.
       - A measured stud without Kg / Piece names `kg`.
       - Rate "4.125" names its box.
     - **Refusals**: "Another product already has this code" becomes "Item Code Already Found" on `code`. The formula sentence goes on `kg`. Anything else keeps its words and no box.
     - **Nothing changed**: `unchanged(editProduct(item), item)` is true; a changed GST % is false.
     - **Same description**: `nameToCheck` is null when the description is empty or is the one the item had. `sameNameItem` ignores case, extra spaces and the item itself.
     - **The 1000 NOS line**: `thousandLine` for a 12 × 75 stud is "1000 NOS = 66.584464 KGS". It is null while Dia is "", "0" or "12.".
2. **The Classic Item Master, its walk first.**
   - Write `handoff/practice-copy/classic-item-check.mjs` (Edge, fresh practice data). Run it on the current build: it must fail at "the Item Master shows".
   - Build:
     - `src/app/(app)/stud-master/classic-item.tsx` (default export `ClassicItem`, with `ItemMasterList`), in the Party Master's pattern.
     - `StudMasterView({ children })` in `stud-master/view.tsx`.
     - In `stud-master/page.tsx`, the page head and `ProductsView` become its children.
     - The `.citem` rules in `globals.css`, after Payment Entry's.
   - The PC copy is updated through a local `inCopy`, as `view.tsx` does it: `offline.ts` is loaded by the bill screen.
   - What the walk checks:
     - A stud typed by keyboard alone.
     - An item without a size, with the empty-description refusal.
     - The same-description question.
     - A taken code and a "P0012" code.
     - Find by ID, by own code, by name and from the list.
     - Edit, then Update with nothing changed and with a change.
     - Measured weight.
     - Status DE-ACTIVE, which the bill's product list no longer offers.
     - Delete of a new item, and of a billed item, which is refused.
     - New, Cancel and Exit asking about a typed item.
     - Alt+N.
     - Every box inside its frame from 1024 to 1536 px, the list showing whole rows at 1366 × 768.
     - A phone at 390 px, and a PC that cannot load Classic's file, keeping the Products page.
     - Pictures in `pictures-classic/`.
3. **Every check, and the record**:
   - The commands: `npm test`, `npm run db:verify`, typecheck and lint.
   - The practice build, `first-loads.mjs` (`/billing`, `/stud-master`), and the walks: walk, outage, classic, classic-invoice, classic-party, classic-dc, classic-pay and classic-item.
   - Pictures at 1366 and 1536 px beside Durga's, and the phone at 390.
   - The paperwork: the README line for the new walk; the Item Master row and order of work in `specs/durga-look.md`; this plan's progress; and `specs/durga-payment-plan.md`'s first progress line, which still says it is not committed or deployed.

## Review focus

- **A reply lost after Save, and Save pressed again**: the second Save asks "This Item Description is already Found: P0013 …" instead of making a twin without a word. Task 1 pins `sameNameItem` finding an item saved a moment ago (another id, the same description); the walk saves the same description twice.
- **An own code of digits only (Durga's "101")**: Find, like the bill, opens Product ID P0101 first when one exists. It is one order everywhere (`findRank`), so it is kept. Task 1 pins both cases, with and without P0101. The report to the owner names it.
- **Update with nothing changed** sends nothing: no new row in the edit log. Task 1 pins `unchanged`; the walk checks that no PUT went out.
- **A size half typed** ("1", "12.", "0", empty): Kg / Piece and the 1000 NOS line stay empty and nothing breaks. Task 1 pins `thousandLine`; the walk types Dia one key at a time.
- **An item set DE-ACTIVE** stays in the Item Master's list, marked, and can be found and set ACTIVE again. The bill stops offering it, on this PC's copy too. The walk checks all three.

## Progress

6 Dec 2026: tasks 1 to 3 built and checked on the practice copy; the same day, each with the owner's yes, committed (`591643d`), pushed and deployed live. This step has no database change.

- `classic-item-check.mjs` 135 of 135 in Edge: a stud typed by keyboard alone; an item without a size; the same description asked about; a taken code and a P-code refused; Find by ID, own code, name, several, nothing and from the list; rates shown as 4.50 and 68.00; Update with nothing changed (no PUT sent) and with a change; a measured weight; a size half typed; DE-ACTIVE (marked in the list, found and made ACTIVE again, no longer offered by the bill or this PC's copy); Delete, and the refusal for an item on bills; every box and word whole from 1024 to 1536 px; the phone, the fallback, the look switch and Exit.
- The other walks, on the same last build: `walk.mjs` 48 ALL GOOD, `outage.mjs` 13 ALL GOOD, `classic-check.mjs` 33 of 33, `classic-invoice-check.mjs` 114 of 114, `classic-party-check.mjs` 117 of 117, `classic-dc-check.mjs` 124 of 124, `classic-pay-check.mjs` 118 of 118.
- `npm test` 1635 of 1637 and `npm run db:verify` 295 of 297: the 2 that fail are the grant tests of `tests/db/products.test.ts`, failing on main since 011 (left to the owner). Typecheck clean; lint 0 errors and the 3 warnings of `party-master.test.ts` from step 3; `tests/billing-math.test.ts` still has its SHA-256.
- First loads (`first-loads.mjs`, which now measures `/stud-master` too): `/billing` 169.98 KB as before (nothing it loads changed), `/stud-master` 154.10 with the Item Master lazy, `/money` 158.73, a bill's page 164.99, `/customers` 151.43, `/dispatch` 150.46, `/home` 148.62.
- The page fits the window from 1024 × 768 to 1536 × 864. The list scrolls inside the screen: 4 items whole on a 768 px high window, 7 at 1536 × 864.
- Found by the check and mended: a found item showed its rates as the Products page does (4.5, 68), where Durga shows 4.50 and 68.00. `itemForm` shows them so, and `unchanged` compares figures as numbers, so Update after only looking still says "Item Master Entry Not Modified".

Choices made while building, beyond the owner's answers:

- A stud may be saved without a description: the bill names it by its size, as the Products page allows. "Empty Item Description not Accepted" is said only for an item without a size.
- Item Code keeps only capitals, digits and . _ / - as they are typed, the characters the route takes.
- Ticking Measured weight puts the formula's weight in Kg / Piece when that box is empty, to be changed to the weighed one.
- The 1000 NOS line gives billing-math's whole figure (66.584464), not the picture's 66.584.
- Below 72rem (1152 px) the labels beside the boxes take the width their words need, so Thread keeps room for "ISO metric RH" at 1024 px; from 72rem the picture's widths.

Limits accepted:

- No item groups and no stock (open point 7). Print stays grey until the reports step.
- An own code of digits only (Durga's "101") opens Product ID P0101 first when one exists, as the bill does (`findRank`).
- The list reads 50 items at a time ("More items").
