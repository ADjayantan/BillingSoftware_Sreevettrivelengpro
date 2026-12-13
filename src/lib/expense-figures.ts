import { sumKg, sumPaise } from './billing-math';
import { decimalToPaise, trimZeros } from './money';
import type { ExpenseRow } from './schemas/expenses';

/** The figures above the list cover every entry, including unpaid bills on older pages. */
export function expenseFigures(rows: readonly ExpenseRow[]) {
  const material = rows.filter((e) => e.category === 'raw_material');
  const unpaid = rows.filter((e) => e.payment_status === 'unpaid');
  const total = (entries: readonly ExpenseRow[]) => sumPaise(entries.map((e) => decimalToPaise(e.total_amount)));
  return {
    count: rows.length,
    unpaidCount: unpaid.length,
    totalPaise: total(rows),
    rawMaterialPaise: total(material),
    rawMaterialKg: trimZeros(sumKg(material.flatMap((e) => e.weight_kg ?? []))),
    inputGstPaise: sumPaise(rows.map((e) => decimalToPaise(e.gst_amount))),
    unpaidPaise: total(unpaid),
  };
}
