/** What the Products page holds while a product is typed, and what it sends. Pure. */
import type { z } from 'zod';
import { weightForPieces, type WeightSpec } from './billing-math';
import { trimZeros } from './money';
import { isStud, ownCode, plainPercent } from './products';
import type { DurgaUnit } from './master-options';
import type { StudItem, studItemInput } from './schemas/masters';

export interface ProductForm {
  name: string;
  hsn: string;
  /** The HSN was filled in by ticking "stud", not typed. */
  hsnOffered: boolean;
  gst: string;
  ratePiece: string;
  rateKg: string;
  isStud: boolean;
  diameter: string;
  length: string;
  thread: string;
  grade: string;
  /** A stud weighed by somebody, instead of computed from its size. */
  measured: boolean;
  /** kg per piece, where it is not computed. */
  kg: string;
  code: string;
  active: boolean;
  shortDescription: string;
  groupId: string;
  purchaseUnit: DurgaUnit;
  stockUnit: DurgaUnit;
  conversion: string;
  location: string;
  openingStock: string;
  stockDate: string;
  minStock: string;
  maxStock: string;
  reorderLevel: string;
  reorderQty: string;
}

/** Nothing is assumed: HSN and GST % are for a person to type. */
export const blankProduct: ProductForm = {
  shortDescription: '', groupId: '', purchaseUnit: 'NOS', stockUnit: 'NOS', conversion: '', location: '',
  openingStock: '', stockDate: '', minStock: '', maxStock: '', reorderLevel: '', reorderQty: '',
  name: '', hsn: '', hsnOffered: false, gst: '', ratePiece: '', rateKg: '',
  isStud: false, diameter: '', length: '', thread: 'ISO metric RH', grade: '', measured: false, kg: '', code: '', active: true,
};

const trimmed = (decimal: string | null): string => (decimal === null ? '' : trimZeros(decimal));

export const editProduct = (p: StudItem): ProductForm => ({
  shortDescription: p.short_description ?? '', groupId: p.group_id ?? '', purchaseUnit: p.purchase_unit ?? 'NOS', stockUnit: p.stock_unit ?? 'NOS',
  conversion: trimmed(p.conversion_factor ?? null), location: p.location ?? '', openingStock: trimmed(p.opening_stock ?? null), stockDate: p.stock_date ?? '',
  minStock: trimmed(p.min_stock ?? null), maxStock: trimmed(p.max_stock ?? null), reorderLevel: trimmed(p.reorder_level ?? null), reorderQty: trimmed(p.reorder_qty ?? null),
  name: p.name ?? '', hsn: p.hsn_sac, hsnOffered: false, gst: trimZeros(p.gst_rate_percent), ratePiece: trimmed(p.default_rate_per_piece), rateKg: trimmed(p.default_rate_per_kg),
  isStud: isStud(p), diameter: trimmed(p.diameter_mm), length: trimmed(p.length_mm), thread: p.thread_type ?? blankProduct.thread, grade: p.material_grade ?? '',
  measured: isStud(p) && p.unit_weight_is_manual, kg: p.unit_weight_is_manual ? trimmed(p.unit_weight_kg) : '', code: ownCode(p) ?? '', active: p.is_active,
});

const STUD_HSN = '731815';

export function setStud(form: ProductForm, on: boolean): ProductForm {
  if (on) return { ...form, isStud: true, ...(form.hsn.trim() === '' ? { hsn: STUD_HSN, hsnOffered: true } : {}) };
  return { ...form, isStud: false, ...(form.hsnOffered ? { hsn: '', hsnOffered: false } : {}) };
}

export const weightSpec = (form: ProductForm): WeightSpec =>
  form.isStud
    ? { diameter_mm: form.diameter.trim(), length_mm: form.length.trim(), manual_unit_weight_kg: form.measured ? form.kg.trim() : null }
    : { diameter_mm: null, length_mm: null, manual_unit_weight_kg: form.kg.trim() || null };

/** A conversion, or null while something it needs is still being typed. */
export function attempt<T>(compute: () => T): T | null {
  try {
    return compute();
  } catch {
    return null;
  }
}

export const unitWeight = (form: ProductForm): string | null => attempt(() => weightForPieces(weightSpec(form), 1));

export function productInput(form: ProductForm): z.input<typeof studItemInput> {
  const size = (value: string): string | null => (form.isStud ? value.trim() : null);
  return {
    short_description: form.shortDescription.trim() || null, group_id: form.groupId || null, purchase_unit: form.purchaseUnit, stock_unit: form.stockUnit,
    conversion_factor: form.conversion.trim() || null, location: form.location.trim().toUpperCase() || null,
    opening_stock: form.openingStock.trim() || null, stock_date: form.stockDate || null, min_stock: form.minStock.trim() || null,
    max_stock: form.maxStock.trim() || null, reorder_level: form.reorderLevel.trim() || null, reorder_qty: form.reorderQty.trim() || null,
    name: form.name, sku_code: form.code, hsn_sac: form.hsn, gst_rate_percent: plainPercent(form.gst),
    diameter_mm: size(form.diameter), length_mm: size(form.length), thread_type: size(form.thread), material_grade: size(form.grade),
    manual_unit_weight_kg: weightSpec(form).manual_unit_weight_kg ?? null,
    default_rate_per_piece: form.ratePiece.trim() || null, default_rate_per_kg: form.rateKg.trim() || null, is_active: form.active,
  };
}
