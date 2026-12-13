/**
 * Durga's Party Master and Item Master reports (specs/durga-report-plan.md): every party or product
 * of the range in the order asked for, an inactive one marked DE-ACTIVE. Pure.
 */
import { sumPaise } from './billing-math';
import { formatPhone } from './india';
import { decimalToPaise, formatPaise, rateText, trimZeros } from './money';
import { oneLine } from './print-documents';
import type { ReportDoc } from './report-doc';
import { deActive, figure, finish, itemName, money, sumRow, text, TOTAL, type ReportHead } from './report-rows';
import { REPORTS } from './report-words';
import type { PinCode, StudItem } from './schemas/masters';
import type { ReportParty } from './schemas/reports';

const PARTIES = [
  text('S.No', 4), text('Code', 6.5), text('Party Name', 22, true), text('Address', 31, true), text('Mobile', 11), text('GST No', 16), figure('Opening', 9.5),
];

export function partyMaster({ head, parties }: { head: ReportHead; parties: readonly ReportParty[] }): ReportDoc {
  const rows = parties.map((party, i) => ({
    cells: [
      String(i + 1), party.party_code, deActive(party.name, party.is_active), oneLine(party.address ?? ''), formatPhone(party.mobile ?? party.phone ?? ''),
      party.gstin ?? '', money(party.opening_balance),
    ],
  }));
  const opening = formatPaise(sumPaise(parties.map((party) => decimalToPaise(party.opening_balance))));
  return finish(REPORTS['party-master'].title, head, PARTIES, rows, sumRow(PARTIES.length, { at: 2, text: TOTAL.grand }, 6, [opening], 'grand'), [`Parties: ${parties.length}`]);
}

const ITEMS = [
  text('S.No', 4), text('Item Code', 12), text('Description', 23, true), text('HSN', 9), figure('GST %', 6.5), figure('Unit Wt (kg)', 10),
  figure('Rate / Piece', 12), figure('Rate / Kg', 12.5), text('Location', 11, true),
];

export function itemMaster({ head, products }: { head: ReportHead; products: readonly StudItem[] }): ReportDoc {
  const rows = products.map((product, i) => ({
    cells: [
      String(i + 1), product.sku_code, deActive(itemName(product), product.is_active), product.hsn_sac, trimZeros(product.gst_rate_percent),
      product.unit_weight_kg === null ? '' : trimZeros(product.unit_weight_kg),
      product.default_rate_per_piece === null ? '' : rateText(product.default_rate_per_piece),
      product.default_rate_per_kg === null ? '' : rateText(product.default_rate_per_kg), product.location ?? '',
    ],
  }));
  return finish(REPORTS['item-master'].title, head, ITEMS, rows, null, [`Items: ${products.length}`]);
}

export function pinMaster(head: ReportHead, offices: readonly PinCode[]): ReportDoc {
  const columns = [text('S.No', 6), text('PIN Code', 11), text('Post Office', 28, true), text('Taluk', 25, true), text('District', 23, true), text('State', 7)];
  const rows = offices.map((p, i) => ({ cells: [String(i + 1), p.pincode, p.post_office, p.taluk, p.district, p.state_code] }));
  return finish(REPORTS['pin-code'].title, head, columns, rows, null, [`Post offices: ${rows.length}`]);
}
