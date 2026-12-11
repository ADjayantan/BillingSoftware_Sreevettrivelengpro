import { z } from 'zod';
import { GST_SAY } from '@/lib/gst-check';
import { isValidGstin } from '@/lib/india';

/** What Verify & Add sends. */
export const gstAsk = z.object({ gstin: z.string().trim().toUpperCase().refine(isValidGstin, GST_SAY.notValid) });

/** Anything of the record may be missing, and a PIN code may come as a number. */
const words = z.union([z.string().max(1000), z.number().transform(String)]).nullish();

/** The GST service's record (gstinapi.in, GET /v1/gstin/…): only what is read here. */
export const gstRecord = z.object({
  data: z.object({
    gstin: z.string(),
    status: z.string().trim().min(1).max(60),
    legal_name: words,
    trade_name: words,
    taxpayer_type: words,
    registration_date: words,
    address: words,
    pincode: words,
    address_details: z
      .object({ building_number: words, building_name: words, floor: words, street: words, landmark: words, locality: words, city: words, district: words, pincode: words })
      .nullish(),
  }),
});
export type GstRecord = z.infer<typeof gstRecord>['data'];
