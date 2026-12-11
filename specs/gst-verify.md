# Verify & Add: a party from its GST No

Status: **built and checked on the practice copy, 11 Dec 2026**. It works on live once its key is there (below).

The owner, 11 Dec 2026 (in Tamil): when another company's GST number is typed, it is to be verified, the company's name and address fetched, and the party added to the Party Master. Pressing **Verify and Add** adds it to the Party Master, and to the Company too. One option like that, at the top.

## What it does

- **Party Master** (`/customers`): a green line over the whole screen: GST No, **Verify** (Alt+V, or Enter in the box) and **Add** (Alt+A, disabled until the number in the box is verified Active). **Verify** checks the number and shows the business's name and place at the top without saving anything; if wanted, **Add** saves the new party with the office's name, address, state, GST Date and (for an SEZ unit) its tick, spending no second check. The database gives the code. The screen then shows the party, the cursor on Edit, for the phone number and the rest.
- **Company** (`/company`): the same two buttons (**Verify**, then **Add**) at the top, for our own number. **Verify** checks the GST No and shows the name and address first; **Add** fills Company name, Office address and GSTIN in the boxes below and **saves nothing**: what stands on every bill is looked at first, then Save company.
- Durga's own Party Master had "GST Checking", which opened the GST website in a box. This stands in its place.

## Decisions

- **The name** is the one the business trades under, else its legal name. **The address** is made of the office's parts in at most three lines, as a bill has it, no place said twice, the PIN code last; the state is left out, as the bill prints it.
- **Only an Active number is added.** Cancelled or Suspended: it says so and adds nothing. A person can still type such a party by hand.
- **One GST No is one party.** A party that has the number is shown, not made again. This is asked first, because each check is paid for.
- **A name like another party's** is asked about (the counter's own rule, `counter-customer.ts`): Yes adds it as another party, No leaves its details in the boxes, unsaved.
- **No address given:** the boxes are filled and the cursor waits on Address.
- A party being typed is never dropped without asking; a party in Edit is left alone.
- Everything goes through the routes that were there: the only new one is `POST /api/gst-check` (signed-in staff and owner only). **No migration.**

## Where the facts come from

The GST portal's own search is for people (it asks for the letters of a picture), and its API is for GST Suvidha Providers. So a provider's service is used: **gstinapi.in** (Surat; reads the GST network for each call). Compared on 11 Dec 2026:

| Service | Free | After that |
|---|---|---|
| **gstinapi.in** | 10 checks when the e-mail is confirmed, up to 75 with its set-up steps; they never run out by date; no card | ₹199 + GST for 250 checks (₹0.80 each), no date limit |
| gstincheck.co.in | 20 checks | prices not shown |
| gstverify.co.in | 10 checks | ₹0.20 each; from its own store of older answers first |
| knowyourgst.com | 2 days, 50 checks | from ₹2,500 |
| Cashfree, Sandbox, Masters India | trial | for larger firms; papers asked |

Only the GST No is sent to it: that and the answer are public. A check that finds nothing costs nothing. To use another service, change `src/lib/gst-lookup.ts` and `src/lib/schemas/gst.ts`.

The key is `GSTIN_API_KEY`, on the server only. It never follows a redirect, and neither it nor a GST No (a person's PAN is inside) is ever written in the logs. Without it the button says "The GST check is not switched on yet".

## What the owner does once

1. https://www.gstinapi.in/register: make an account, confirm the e-mail, then https://www.gstinapi.in/api-keys: make a key and copy it.
2. Vercel › studflow › Settings › Environment Variables: name `GSTIN_API_KEY`, value the key, Save. (Never in a chat or a file.)
3. The next deploy has it.

## How it is checked

- `tests/gst-check.test.ts` (the screens' side), `tests/gst-lookup.test.ts` (the service's answers, the address), `tests/api/gst-check.test.ts` (who may ask; nothing of the service or the key in a reply).
- `handoff/practice-copy/gst-verify-check.mjs`: 61 checks in a real browser, against a pretend GST service with made-up numbers. No real number was looked up: that needs the key.
