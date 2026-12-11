# Durga: Invoice Print and DC Print by From and To

Owner, 11 December 2026: Drive connection and printer batch printing are the two important features; build batch printing. This is the printing portion of part 2 in `durga-checklist.md`. The pending reports remain separate work.

## Behaviour

- Transaction - Reports > Sales > Invoice Print (`/invoice-print`): Type REGULAR / LABOUR, From, To, Copy Type, Screen (Alt+S), Print (Alt+P). The same entry is also on Bills and More.
- Transaction - Reports > Delivery Challan > DC Print (`/dc-print`): From, To, copies, Screen and Print. Its band is cyan, as in Durga. More has the same entry.
- From and To list the current financial year's numbers. Regular and labour bills have separate choices. Enter advances through boxes; the screen's Alt keys win over the menu's.
- Copies: Original, Duplicate, Triplicate, Extra Copy, or All copies. Existing All copies keeps the existing labels and counts. A4 and A5 use the existing drawings without changing any money or GST.
- Screen opens all selected documents in numeric order in one preview. Print opens that preview and sends it as one print job. All pages/copies of each document stay together.
- Returning from preview keeps the range, invoice type, copy and paper. The Invoice Print screen links to the full Bill list. While pages load the form cannot send another request.
- Cancelled numbers remain in the range and print with the existing CANCELLED stamp. Direct invoices have no DC added. Job-work challans still draw their returned material from the invoice.
- Up to 100 documents per job. Invalid or reversed ranges, different years/types, unavailable endpoints and oversized jobs are refused on the server as well as the form. All reads use the signed-in client and existing RLS.

## Installed PC app compatibility

A range prints at `/invoices/<first document uuid>/print?batchTo=<last uuid>`, with `challan=1` for DCs. The installed app already allows that UUID print path and reads its paper from the address. There is no change to the Electron bridge or installer. The entire packet is printed once, with one matching `@page` rule.

An explicit Print carries `auto=1`. The preview removes that flag before sending the job; refreshing or changing paper/copies does not resend it. The user can still press Print again deliberately.

## Implementation

`print-batch-form.ts` holds the shared choices, range checks and address. `print-batch.ts` validates minimal metadata, walks the selected range past API row limits, bounds the job before reading its documents, then uses the existing readers/drawings four documents at a time. Drawing keys are namespaced by document ID so one packet has no duplicate page keys.

`components/classic/print-range.tsx` draws both forms. The existing UUID print page draws the batch; the existing Print button handles an explicit one-time automatic request.

No migration, numbering changes, live test bills or real printing are needed to build this feature. A physical printer is not installed on the development PC; practice checks use made-up data and PDFs.

## Validation

- `tests/print-batch-form.test.ts`: choices, invalid ranges, the installed app's URL policy, fields and keys.
- `tests/print-batch.test.ts`: real SQL/RLS, numeric ordering, cancellations, copy labels, actual PDF page count, unique page keys, regular/labour separation, DCs and the server limit. A one-row API ceiling exercises range pagination.
- Existing print, sheet and desktop-policy tests remain required; frozen billing tests and applied migrations are unchanged.
- Practice screenshots, A4/A5 previews, keyboard checks, full checks and size measurement are the final review before asking to commit/push/deploy.

11 December result: 150 targeted print/menu/desktop-policy checks passed; the full run is 2,334 passed with only the two older ID-counter-grant failures from migration 011 in `tests/db/products.test.ts`. `db:verify`: 371 passed and those same two failed. Lint has no errors (nine existing warnings); typecheck and the practice production build pass. Browser review confirmed one nine-page job, no automatic repeat after cancel/reload, the DC range with Extra Copy, error sentences and preserved return selections. New route first loads are 146.25 KB gzip, below 170 KB. The owner approved commit, push and deployment on 11 December. Physical printer testing is pending; check the deployment record for the live version.
