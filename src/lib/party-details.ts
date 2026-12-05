/**
 * A customer known only by the fields from before 012 (a bill's snapshot, one made at the counter):
 * the Party Master's fields, empty. Here and not in schemas/masters.ts, so that the bill's own code
 * (bill-form.ts, customer-form.ts) does not bring Zod into the browser (tests/first-load.test.ts).
 */
export const NO_PARTY_DETAILS = { party_code: null, mobile: null, email: null, contact_person: null, contact_mobile: null, gst_date: null } as const;
