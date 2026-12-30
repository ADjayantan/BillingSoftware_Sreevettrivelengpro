import { PARTY_TYPES, DURGA_UNITS } from '../master-options';
import { z } from 'zod';
import { ITEM_CODE_HINT, validItemCode } from '../stud-code';
import { productCodePattern } from '../group-form';
import { isValidGstin } from '@/lib/india';
import * as c from './common';

// ---- Customers --------------------------------------------------------------
export { PARTY_TYPES, DURGA_UNITS, type PartyType, type DurgaUnit } from '../master-options';

const gstin = z
  .string()
  .transform((value) => value.replace(/\s+/g, '').toUpperCase())
  .pipe(z.union([z.literal('').transform(() => null), z.string().refine(isValidGstin, 'This GSTIN is not valid: check each character')]));

/**
 * Durga's Party Master fields (migration 012). Sent empty: null, cleared (an empty code asks the
 * database for one). Not sent: left out, so the column stays as it is; a screen that does not know
 * these fields never clears them.
 */
const orKept = <T extends z.ZodType>(field: T) => z.union([z.null(), field]).optional();
const blank = z.literal('').transform(() => null);
const partyCode = z.string().trim().pipe(z.union([blank, z.string().toUpperCase().regex(/^[A-Z][A-Z0-9]{0,4}$/, 'A party code is a letter and up to 4 more letters or digits, like K001')]));
const partyPhone = z.union([blank, c.phone]);
const email = z.string().trim().pipe(z.union([blank, z.email('This e-mail does not look right').max(120)]));
const contactPerson = z.string().trim().pipe(z.union([blank, z.string().max(60)]));
const gstDate = z.union([blank, c.isoDate]);
const upperText = (max: number) => z.string().trim().toUpperCase().pipe(z.union([blank, z.string().max(max)]));
const plainText = (max: number) => z.string().trim().pipe(z.union([blank, z.string().max(max)]));
const pincode = z.string().trim().pipe(z.union([blank, z.string().regex(/^[1-9]\d{5}$/, 'A PIN code has 6 digits, like 641001')]));

export const customerInput = z
  .object({
    name: c.requiredText(120),
    gstin: gstin.nullish().transform((value) => value ?? null),
    phone: c.optionalPhone,
    state_code: c.stateCode,
    is_sez: z.boolean().default(false),
    credit_days: z.number().int().min(0).max(365),
    address: c.optionalText(500),
    opening_balance: c.signedRupees.default('0'),
    is_active: z.boolean().default(true),
    party_code: orKept(partyCode),
    mobile: orKept(partyPhone),
    email: orKept(email),
    contact_person: orKept(contactPerson),
    contact_mobile: orKept(partyPhone),
    gst_date: orKept(gstDate),
    street_place: orKept(plainText(500)),
    post_office: orKept(upperText(60)),
    pincode: orKept(pincode),
    taluk: orKept(upperText(60)),
    district: orKept(upperText(60)),
    party_type: z.enum(PARTY_TYPES).optional(),
    fax: orKept(plainText(20)),
    website: orKept(plainText(120)),
  })
  .refine((value) => !value.gst_date || value.gstin !== null, {
    path: ['gst_date'],
    message: 'A GST date needs the GSTIN',
  })
  .refine((value) => value.gstin === null || value.gstin.startsWith(value.state_code), {
    path: ['state_code'],
    message: 'The state does not match the first two digits of the GSTIN',
  })
  .refine((value) => value.gstin === null || value.address !== null, {
    path: ['address'],
    message: 'A GST-registered customer needs an address (Rule 46)',
  })
  .refine((value) => !value.is_sez || value.gstin !== null, {
    path: ['gstin'],
    message: 'An SEZ unit needs its GSTIN',
  });

export const customerRow = z.object({
  id: c.id,
  name: z.string(),
  gstin: z.string().nullable(),
  phone: z.string().nullable(),
  state_code: z.string(),
  is_sez: z.boolean(),
  credit_days: z.number(),
  address: z.string().nullable(),
  opening_balance: z.string(),
  is_active: z.boolean(),
  // Migration 012. A copy kept on a PC from before it, or a customer only this device has, has none.
  party_code: z.string().nullable().default(null),
  mobile: z.string().nullable().default(null),
  email: z.string().nullable().default(null),
  contact_person: z.string().nullable().default(null),
  contact_mobile: z.string().nullable().default(null),
  gst_date: z.string().nullable().default(null),
  // Migration 020: Durga Part 3 Party Master extra fields (optional so older mocks and copies stay valid).
  street_place: z.string().nullable().optional(),
  post_office: z.string().nullable().optional(),
  pincode: z.string().nullable().optional(),
  taluk: z.string().nullable().optional(),
  district: z.string().nullable().optional(),
  party_type: z.enum(PARTY_TYPES).optional(),
  fax: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
});
export type Customer = z.infer<typeof customerRow>;

// ---- Products (studs are the ones with a size) ------------------------------
const orNull = <T>(value: T | null | undefined): T | null => value ?? null;

/** Optional. Without one the database keeps the product ID there. */
const ownCode = z
  .string()
  .trim()
  .toUpperCase()
  .refine((code) => code === '' || validItemCode(code), ITEM_CODE_HINT)
  .refine((code) => !/^P\d+$/.test(code),'Codes like P0007 are product IDs, given automatically: use another code')
  .nullish()
  .transform((code) => code || null);

export const studItemInput = z
  .object({
    name: c.optionalText(120),
    sku_code: ownCode,
    diameter_mm: c.positiveDecimal(3, 3).refine((value) => Number(value) <= 200, 'At most 200 mm').nullish().transform(orNull),
    length_mm: c.positiveDecimal(2, 5).refine((value) => Number(value) <= 10_000, 'At most 10,000 mm').nullish().transform(orNull),
    thread_type: c.optionalText(80),
    material_grade: c.materialGrade.nullish().transform(orNull),
    hsn_sac: c.hsnSac,
    /** Always typed by a person: no default anywhere. */
    gst_rate_percent: z.string('Type the GST %').trim().min(1, 'Type the GST %').pipe(c.gstRate),
    /** A measured weight. Null computes the steel formula for a stud, and is no weight for anything else. */
    manual_unit_weight_kg: c.positiveDecimal(6, 6).nullish().transform(orNull),
    default_rate_per_piece: c.rupees.nullish().transform(orNull),
    default_rate_per_kg: c.rupees.nullish().transform(orNull),
    is_active: z.boolean().default(true),
    // Migration 020: Durga Part 3 Item Master extra fields (kept optional for existing clients).
    short_description: orKept(plainText(40)),
    group_id: orKept(z.string().trim().pipe(z.union([blank, c.id]))),
    purchase_unit: z.enum(DURGA_UNITS).optional(),
    stock_unit: z.enum(DURGA_UNITS).optional(),
    conversion_factor: orKept(
      z.string().trim().pipe(z.union([blank, c.positiveDecimal(4, 7).refine((v) => Number(v) <= 1_000_000, 'At most 1,000,000')])),
    ),
    location: orKept(upperText(20)),
    opening_stock: orKept(
      z.string().trim().pipe(z.union([blank, c.decimal(3, 9).refine((v) => Number(v) <= 100_000_000, 'At most 100,000,000')])),
    ),
    stock_date: orKept(z.union([blank, c.isoDate])),
    min_stock: orKept(z.string().trim().pipe(z.union([blank, c.decimal(3, 9).refine((v) => Number(v) <= 100_000_000, 'At most 100,000,000')]))),
    max_stock: orKept(z.string().trim().pipe(z.union([blank, c.decimal(3, 9).refine((v) => Number(v) <= 100_000_000, 'At most 100,000,000')]))),
    reorder_level: orKept(
      z.string().trim().pipe(z.union([blank, c.decimal(3, 9).refine((v) => Number(v) <= 100_000_000, 'At most 100,000,000')])),
    ),
    reorder_qty: orKept(
      z.string().trim().pipe(z.union([blank, c.decimal(3, 9).refine((v) => Number(v) <= 100_000_000, 'At most 100,000,000')])),
    ),
  })
  .refine(
    (p) => new Set([p.diameter_mm, p.length_mm, p.thread_type, p.material_grade].map((value) => value === null)).size === 1,
    'A stud needs its diameter, length, thread and grade',
  )
  .refine((p) => p.min_stock == null || p.max_stock == null || Number(p.max_stock) >= Number(p.min_stock), {
    path: ['max_stock'], message: 'Max Stock must be at least Min Stock',
  })
  .refine((p) => p.diameter_mm !== null || p.name !== null, 'Give the product a name');

export const studItemRow = z.object({
  id: c.id,
  /** The product ID, shown as P0007. */
  product_no: z.number().int(),
  name: z.string().nullable(),
  sku_code: z.string(),
  /** Name, code and size in capitals: what searching looks in, here and on the PC. */
  search_text: z.string(),
  diameter_mm: z.string().nullable(),
  length_mm: z.string().nullable(),
  thread_type: z.string().nullable(),
  material_grade: z.string().nullable(),
  hsn_sac: z.string(),
  gst_rate_percent: z.string(),
  unit_weight_kg: z.string().nullable(),
  unit_weight_is_manual: z.boolean(),
  default_rate_per_piece: z.string().nullable(),
  default_rate_per_kg: z.string().nullable(),
  is_active: z.boolean(),
  short_description: z.string().nullable().optional(),
  group_id: z.string().nullable().optional(),
  purchase_unit: z.enum(DURGA_UNITS).optional(),
  stock_unit: z.enum(DURGA_UNITS).optional(),
  conversion_factor: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  opening_stock: z.string().nullable().optional(),
  stock_date: z.string().nullable().optional(),
  min_stock: z.string().nullable().optional(),
  max_stock: z.string().nullable().optional(),
  reorder_level: z.string().nullable().optional(),
  reorder_qty: z.string().nullable().optional(),
});
export type StudItem = z.infer<typeof studItemRow>;

// ---- Pin Code Master (020) --------------------------------------------------
export const pinCodeInput = z.object({
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode'),
  post_office: z.string().trim().min(1, 'Enter Post Office').max(60).toUpperCase(),
  taluk: z.string().trim().min(1, 'Enter Taluk').max(60).toUpperCase(),
  district: z.string().trim().min(1, 'Enter District').max(60).toUpperCase(),
  state_code: c.stateCode.default('33'),
});

export const pinCodeRow = z.object({
  id: c.id,
  pincode: z.string(),
  post_office: z.string(),
  taluk: z.string(),
  district: z.string(),
  state_code: z.string(),
});
export type PinCode = z.infer<typeof pinCodeRow>;

// ---- Item Group Master (020) ------------------------------------------------
// Older clients send category numbers. Never coerce a typed code such as 001 to a number.
const groupProductCode = z.union([z.string(), z.number().int().min(0).max(9)])
  .transform((code) => String(code).trim().toUpperCase()).pipe(z.string().regex(productCodePattern, 'Check Product Code'));

export const itemGroupInput = z.object({
  group_code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,5}$/, 'Check Group Code'),
  group_name: z.string().trim().min(1, 'Enter Group Name').max(40).toUpperCase(),
  product_code: groupProductCode,
  hsn_sac: z.string().trim().pipe(z.union([blank, c.hsnSac])).nullish().transform(orNull),
  size_length: z
    .string()
    .trim()
    .pipe(z.union([blank, c.positiveDecimal(2, 5).refine((v) => Number(v) <= 10_000, 'At most 10,000 mm')]))
    .nullish()
    .transform(orNull),
  rate: z
    .string()
    .trim()
    .pipe(z.union([blank, c.decimal(4, 9).refine((v) => Number(v) <= 100_000_000, 'Too large')]))
    .nullish()
    .transform(orNull),
});

export const itemGroupRow = z.object({
  id: c.id,
  group_code: z.string(),
  group_name: z.string(),
  product_code: groupProductCode,
  hsn_sac: z.string().nullable(),
  size_length: z.string().nullable(),
  rate: z.string().nullable(),
});
export type ItemGroup = z.infer<typeof itemGroupRow>;

// ---- Job-work ledger --------------------------------------------------------
export const jobWorkInput = z.object({
  customer_id: c.id,
  party_dc_no: c.requiredText(40),
  party_dc_date: c.isoDate,
  material_grade: c.materialGrade,
  description: c.optionalText(300),
  inward_weight_kg: c.positiveDecimal(3, 8),
  outward_weight_kg: c.decimal(3, 8).default('0'),
  scrap_weight_kg: c.decimal(3, 8).default('0'),
  notes: c.optionalText(1000),
  status: z.enum(['open', 'closed']).default('open'),
  close_reason: z.string().trim().min(3).max(300).nullish().transform((value) => value ?? null),
});

export const jobWorkRow = z.object({
  id: c.id,
  customer_id: c.id,
  party_dc_no: z.string(),
  party_dc_date: z.string(),
  material_grade: z.string(),
  description: z.string().nullable(),
  inward_weight_kg: z.string(),
  outward_weight_kg: z.string(),
  scrap_weight_kg: z.string(),
  balance_weight_kg: z.string(),
  status: z.enum(['open', 'closed']),
  close_reason: z.string().nullable(),
  notes: z.string().nullable(),
});
export type JobWorkLot = z.infer<typeof jobWorkRow>;

// ---- Company profile --------------------------------------------------------
export const companyInput = z.object({
  legal_name: c.requiredText(120),
  tagline: c.optionalText(160),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().refine((value) => value.startsWith('33') && isValidGstin(value), 'Enter a valid Tamil Nadu (33) GSTIN')),
  address: c.requiredText(500),
  factory_address: c.optionalText(500),
  phone: c.optionalPhone,
  /** Kept as it stands on the bill: '0422 - 1234567'. */
  office_phone: z
    .union([z.literal('').transform(() => null), z.null(), z.string().trim().regex(/^(?=.*\d{4})[0-9+()/, -]{6,40}$/, 'Use digits, for example 0422 - 1234567')])
    .optional()
    .transform((value) => value ?? null),
  email: z.union([z.literal('').transform(() => null), z.null(), z.email().max(120)]).optional().transform((value) => value ?? null),
  bank_name: c.optionalText(80),
  bank_branch: c.optionalText(80),
  bank_account_no: z
    .union([z.literal('').transform(() => null), z.null(), z.string().trim().regex(/^\d{6,20}$/, 'Digits only')])
    .optional()
    .transform((value) => value ?? null),
  bank_ifsc: z
    .union([z.literal('').transform(() => null), z.null(), z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC looks like ABCD0123456'))])
    .optional()
    .transform((value) => value ?? null),
});

export const companyRow = z.object({
  legal_name: z.string(),
  tagline: z.string().nullable(),
  gstin: z.string(),
  address: z.string(),
  factory_address: z.string().nullable(),
  state_code: z.string(),
  phone: z.string().nullable(),
  office_phone: z.string().nullable(),
  email: z.string().nullable(),
  bank_name: z.string().nullable(),
  bank_branch: z.string().nullable(),
  bank_account_no: z.string().nullable(),
  bank_ifsc: z.string().nullable(),
});
export type Company = z.infer<typeof companyRow>;
