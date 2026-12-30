/**
 * Durga's Party Master and Item Master reports (specs/durga-report-plan.md): every party or product
 * of the range in the order asked for, an inactive one marked DE-ACTIVE. Pure.
 */
import { formatPhone } from './india';
import { trimZeros } from './money';
import { oneLine } from './print-documents';
import type { ReportDoc } from './report-doc';
import { deActive, figure, finish, itemName, text, type ReportHead } from './report-rows';
import { REPORTS } from './report-words';
import type { PinCode, StudItem } from './schemas/masters';
import type { ReportParty } from './schemas/reports';

const PARTIES = [
  text('S.No', 5), text('Party Code', 11), text('Party Name', 22, true),
  text('GST No', 18), text('Address', 30, true), text('Phone', 14, true),
];

export function partyMaster({ head, parties }: { head: ReportHead; parties: readonly ReportParty[] }): ReportDoc {
  const rows = parties.map((party, i) => ({
    cells: [
      String(i + 1), party.party_code, deActive(party.name, party.is_active), party.gstin ?? '',
      oneLine(party.address ?? ''),
      [...new Set([party.phone, party.mobile].map((value) => formatPhone(value?.trim() ?? '')).filter(Boolean))].join(' / '),
    ],
  }));
  return { ...finish(REPORTS['party-master'].title, head, PARTIES, rows, null, [`Parties: ${parties.length}`]), layout: 'master-table' };
}

export function itemMaster({ head, products, byLocation = false }: {
  head: ReportHead; products: readonly StudItem[]; byLocation?: boolean;
}): ReportDoc {
  const columns = [text('Item Code', 25, true), text('Description', byLocation ? 37 : 55, true), figure('Stock', 20)];
  if (byLocation) columns.push(text('Location', 18, true));
  const rows = products.map((product) => ({
    itemGroup: product.group_id ?? null,
    cells: [
      product.sku_code, deActive(itemName(product), product.is_active),
      product.opening_stock == null ? '—' : [trimZeros(product.opening_stock), product.stock_unit].filter(Boolean).join(' '),
      ...(byLocation ? [product.location ?? ''] : []),
    ],
  }));
  return { ...finish(REPORTS['item-master'].title, head, columns, rows, null, [`Items: ${products.length}`]), layout: 'master-table' };
}

export function pinMaster(head: ReportHead, offices: readonly PinCode[]): ReportDoc {
  const columns = [text('S.No', 6), text('PIN Code', 11), text('Post Office', 28, true), text('Taluk', 25, true), text('District', 23, true), text('State', 7)];
  const rows = offices.map((p, i) => ({ cells: [String(i + 1), p.pincode, p.post_office, p.taluk, p.district, p.state_code] }));
  return finish(REPORTS['pin-code'].title, head, columns, rows, null, [`Post offices: ${rows.length}`]);
}
