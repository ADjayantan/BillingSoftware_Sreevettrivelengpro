# Durga's features in StudFlow: the check of 10 December 2026

The owner, 10 Dec 2026 (in Tamil): check once more; **everything is to be as in Durga**; the look may change a little, which they will say later; check whether all the features are there as they are. So what was left out on 1 to 9 December ("one company", "purchases stay in Expenses", Party Master with one address box, Item Master without groups, "Way 1" for the challan) is open again. Durga's spelling stays corrected.

**How it was checked.** Durga's description (the owner's master prompt: every box, list, button and sentence of its 40 screens) read in full, beside StudFlow's code at `2aa58a1` and its screens on the practice copy, where all 1001 checks of the eleven walks passed. Durga itself was not run: it and its records are on the office PC.

**In short.** Durga's menu has 32 places that open something (Exit apart). On 10 December **5 were there as in Durga, 16 partly, 11 not at all**; with part 1 of the order below (migration 017, built 10 and 11 December: Customer Order, Delivery Challan, the whole Sales Invoice) it is **8, 13 and 11**. The rows of part 1 say so.

**11 December build:** Invoice Print and DC Print by From and To are built and checked (`specs/durga-batch-print-plan.md`); the owner approved commit, push and deployment. With those two screens the built count is **10 as in Durga, 11 partly, 11 not yet**. Check the deployment record for the live version. The pending reports of part 2 remain to be built.

**What could not be checked:** the paper of Durga's reports. The description names their Crystal layouts but not what stands on them, so the columns of StudFlow's printed reports are its own. A photo of one printed page of each would settle it.

## Durga's menu, place by place

✓ as in Durga · ◐ partly, or another screen in its place · ✗ not there · – opens nothing in Durga either

| Place | | What differs or is missing |
|---|---|---|
| **Master** | | |
| Item Master | ◐ | Short Description, Item Group and the Group button (Group Master), Purchase Unit, Stk Unit, Convt, Location, Open Stock, Stock Date, Min and Max Stock, Re-Order Level and Qty, Print |
| Party Master | ◐ | Street/Place, Post Office, PIN, Taluk, District (one Address box instead) and the address filled from the PIN; Type; Fax; Web Site; Print. (Her GST web box: **Verify & Add** stands at the top instead, `gst-verify.md`) |
| Rate Master | ✓ | Store Unit is NOS or KGS |
| Pin Code Master | ✗ | |
| Company | ◐ | StudFlow's own page; Code, Area/City, Phone 2, Fax, Website, Opening Date, GST Date, the two logos |
| **Master - Report** | | |
| Item Master | ◐ | LOCATION |
| Party Master | ✓ | |
| Rate Master | – | |
| Pin Code Master | ✗ | |
| **Transaction** | | |
| Invoice | ✓ | part 1; the list below is what it lacked before |
| Purchase Entry | ◐ | opens Expenses: no item lines, no CGST / SGST / IGST, no stock |
| Payment Entry | ◐ | Payment For is SALES only (LABOUR bills are paid with it; no PURCHASE); Print |
| Production Entry | ✗ | |
| Customer Order | ✓ | part 1 (`/orders`); quotations stay on More |
| Delivery Challan | ✓ | part 1: made before its bill; the vehicle, the driver and "where it is" stay, behind a button |
| **Transaction - Reports** | | |
| Sales › Invoice Print | ✓ built | From and To, REGULAR/LABOUR, copy type, A4/A5, Screen and one Print job; up to 100 |
| Sales › Sales Register | ✓ | |
| Sales › Sales Report | ✓ | |
| Sales › Sales Invoice Pending | ✗ | part 2 (the challan before its bill is there now) |
| Purchase › Purchase Register | ✗ | needs Purchase Entry |
| Purchase › Purchase Report | ✗ | needs Purchase Entry |
| Payment › Payment Register | ◐ | PURCHASE |
| Payment › Payment Pending | ◐ | PURCHASE |
| Payment › Payment Reg - Invoice | ◐ | PURCHASE |
| Customer Order › Order Register | ✗ | part 2 (Customer Order is there now) |
| Customer Order › Order Pending | ✗ | part 2 (Customer Order is there now) |
| Delivery Challan › DC Print | ✓ built | From and To on Durga's cyan band, copies, A4/A5, Screen and one Print job; up to 100 |
| Delivery Challan › DC Register | ◐ | ORDER MODE (part 2) |
| Production › Stock Ledger | ✗ | needs stock |
| **The rest of the bar** | | |
| Utilities › User Entry | ✗ | users and user names only through the SQL editor; owner and staff, no tick lists of rights |
| Utilities › Password Change | ✓ | no password hint (kept on purpose) |
| Company Change | ✗ | one company; the year comes from the bill date |
| Backup | ◐ | opens the Company page: the weekly copy goes to Google Drive by itself while Drive is connected; no "Backup now" |

Besides the menu: Login is as Durga's; the Company Selection window after it is not there.

## The Sales Invoice, the screen used most

There: REGULAR and LABOUR, "Check Last Invoice Date", the party list with double-click, quantity, rate, unit, HSN, item Update, the Delete key, Freight, Taxable, CGST and SGST or IGST, Rounded Off, NET AMOUNT; New, Find, Edit, Update, Save, Delete, Print, Cancel, Exit with Durga's questions.

Missing or different on 10 December (all of it built in part 1, but that GST follows the party: TN or Other State is shown, not chosen):

- **Order Mode** is a closed box with DIRECT only: no DC, no ORDER, no Pending Details, none of their sentences.
- **Ref No and Ref Date** of a line; in the list also Or Mode, DC No, DC Date, DC Qty, Order No, Order Date.
- **Discount** % and amount.
- **Rate Generation** (Alt+R; Old Rate, Size, Length, Rate, Disc, New Rate; Modify).
- **TN Sales / Other State Sales** and the CGST, SGST and IGST % are shown, not chosen or typed.
- **Prepared** and **Dispatched** times; Transport as one text box (a button opens vehicle, driver and LR instead).
- Party Code and Item Code as boxes of their own; the item's Delete button; "Selected Item Already added".
- After Save a page with Print A4 and A5 comes instead of "Do You want to Print This Report".
- The saved bills show only in Find, at the right, without Type, Code and Grand Total; a found bill shows no Item Code.

## Habits of every screen

- Boxes are closed until New or Find in Durga; here typing starts at once.
- Capitals as typed: here only in code and find boxes, not in names and descriptions.
- Digits only as typed in quantity, amount, phone and stock boxes: here mostly refused at Save.
- The next number is filled on New: here "On Save" (kept on purpose).
- Rights per screen ("You are not allowed this Option"): here owner and staff only.

## Kept different on purpose

- **Delete on a bill cancels it**: GST keeps every number.
- **Numbers are given at Save**, by the database: two PCs, or one without internet, never take the same number.
- **Passwords** are never kept in readable form, so there is no hint.
- **Backup**: Durga's copies the wrong database the moment it opens; here it goes to Drive.

Durga's screens that are not on its menu (Payment Entry Old, Payment Post, Process Master, Bill of Material, the payment checker) stay out: its staff never see them.

## Order (agreed 10 Dec 2026)

1. **Order, challan, bill**: Customer Order, a challan before its bill, and the Sales Invoice with every box of Durga's. **Built** (`specs/durga-order-plan.md`).
2. **What these make possible**: Sales Invoice Pending, Order Register, Order Pending, DC Register's ORDER MODE; Invoice Print and DC Print by From and To.
3. **Masters**: Party Master's address, Type and the rest; Pin Code Master and its report; Item Group, units and Location.
4. **Stock**: opening stock, Production Entry, Stock Ledger.
5. **Purchase**: Purchase Entry, its two reports, Payment For PURCHASE.
6. **User Entry** with rights, Company as in Durga, Company Change, Backup now.

The live database holds no bill, challan, customer or item yet (10 Dec), and neither series is opened: changing its tables now touches no one's records.
