/** Finds customers, products and lots: from the cloud, or from this PC when the cloud is silent. */
import { api, isDown, type ApiResult } from './api-client';
import { connection } from './connection';
import { stateLabel } from './india';
import { offlineEngine, type OfflineEngine } from './offline';
import { findRank, isStud, lineText, productDetail, productLabel, typedProductNo } from './products';
import type { Customer, JobWorkLot, StudItem } from './schemas/masters';

export interface Option<T> {
  key: string;
  label: string;
  detail?: string;
  value: T;
  /** A guess at what was typed, not it: Enter alone never takes one. */
  loose?: true;
  /** What was typed names this one exactly (a party's code): nothing new to add. */
  exact?: true;
}

export interface OptionPage<T> {
  options: Option<T>[];
  more?: () => Promise<OptionPage<T>>;
}

/** More than this is not a list to choose from. */
const SHOWN = 12;

/** Long enough for slow mobile data, short enough not to stall typing. */
const SEARCH_TIMEOUT = 4000;

/** Known to be offline: do not make every keystroke wait for a timeout. A probe notices the return. */
const skipCloud = (): boolean => connection() === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);

async function cloudOrCache<T>(path: string, cached: (engine: OfflineEngine) => Promise<T[]>): Promise<T[]> {
  if (!skipCloud()) {
    const result: ApiResult<{ rows: T[] }> = await api(path, 'GET', undefined, SEARCH_TIMEOUT);
    if (result.ok) return result.data.rows;
    // "Signed out" or "not allowed" is an answer, and the copy on this PC must not get around it.
    if (!isDown(result) && result.status < 500) return [];
  }
  const engine = await offlineEngine();
  if (!engine) return [];
  try {
    return await cached(engine);
  } catch {
    return [];
  }
}

export const customerDetail = (customer: Customer): string =>
  `${customer.party_code ? `${customer.party_code} · ` : ''}${customer.gstin ?? 'No GSTIN'} · ${stateLabel(customer.state_code)}${customer.is_sez ? ' · SEZ' : ''}`;

/** A typed party code puts that party first: a Durga code like KPW may also sit inside a name or GSTIN. */
export function codeFirst<T extends { party_code: string | null }>(rows: readonly T[], q: string): T[] {
  const code = q.trim().toUpperCase();
  return [...rows.filter((row) => row.party_code === code), ...rows.filter((row) => row.party_code !== code)];
}

/**
 * The parties to offer for what was typed: those saved only on this PC first (no code yet), then the
 * cloud's (or this PC's copy) with a typed code's party on top; never a DE-ACTIVE one.
 */
export function customerOptions(cloud: readonly Customer[], here: readonly Customer[], q: string): Option<Customer>[] {
  const waiting = new Set(here.map((customer) => customer.id));
  const code = q.trim().toUpperCase();
  return [
    ...here.map((customer) => ({ key: customer.id, label: customer.name, detail: `${customerDetail(customer)} · new, saved on this device`, value: customer })),
    ...codeFirst(cloud, q)
      .filter((row) => row.is_active && !waiting.has(row.id))
      .map((row) => ({ key: row.id, label: row.name, detail: customerDetail(row), value: row, ...(row.party_code === code ? { exact: true as const } : {}) })),
  ].slice(0, SHOWN);
}

export async function searchCustomers(q: string): Promise<Option<Customer>[]> {
  const [rows, here] = await Promise.all([
    cloudOrCache(`/api/customers?${new URLSearchParams({ q }).toString()}`, (engine) => engine.cachedCustomers(q)),
    offlineEngine().then((engine) => engine?.unsyncedCustomers(q) ?? []).catch(() => []),
  ]);
  return customerOptions(rows, here, q);
}

/** A bill's party and date: the cloud offers its products at the party's Rate Master rate of that day (014). */
export interface PricedFor {
  id: string;
  on: string;
}

/** The copy on this PC holds the products' own rates: offline, a bill takes those. */
export async function searchStuds(q: string, party?: PricedFor | null): Promise<Option<StudItem>[]> {
  const asked = new URLSearchParams({ q, ...(party ? { party: party.id, on: party.on } : {}) });
  const rows = await cloudOrCache(`/api/stud-items?${asked.toString()}`, (engine) => engine.cachedStuds(q));
  const byId = typedProductNo(q) !== null;
  return rows
    .filter((row) => row.is_active)
    .map((row) => ({ row, rank: findRank(row, q) }))
    .sort((a, b) => a.rank - b.rank) // stable: within a rank they stay in ID order
    .slice(0, SHOWN)
    .map(({ row, rank }) => ({
      key: row.id, label: productLabel(row), detail: productDetail(row), value: row,
      // Somebody who typed a number means that ID, not whatever has the number in its name.
      ...(byId && rank >= 2 ? { loose: true as const } : {}),
    }));
}

/** A group can contain more than the twelve usual suggestions. Load another page on scroll. */
export async function groupItems(q: string, group: string, party: PricedFor | null, page = 1): Promise<OptionPage<StudItem>> {
  const params = new URLSearchParams({ q, group, active: '1', page: String(page), ...(party ? { party: party.id, on: party.on } : {}) });
  let result: { rows: StudItem[]; hasMore: boolean } | undefined;
  if (!skipCloud()) {
    const response = await api<{ rows: StudItem[]; hasMore: boolean }>('/api/stud-items?' + params, 'GET', undefined, SEARCH_TIMEOUT);
    if (response.ok) result = response.data;
    else if (!isDown(response) && response.status < 500) return { options: [] };
  }
  if (!result) {
    const engine = await offlineEngine();
    if (!engine) return { options: [] };
    const end = page * 50;
    const found = await engine.cachedStuds(q, group, end + 1).catch(() => []);
    result = { rows: found.slice(end - 50, end), hasMore: found.length > end };
  }
  const byId = typedProductNo(q) !== null;
  const options = result.rows
    .filter((row) => row.is_active && row.group_id === group)
    .map((row) => ({ row, rank: findRank(row, q) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ row, rank }) => ({
      key: row.id, label: row.sku_code, detail: lineText(row, 'supply'), value: row,
      ...(byId && rank >= 2 ? { loose: true as const } : {}),
    }));
  return result.hasMore ? { options, more: () => groupItems(q, group, party, page + 1) } : { options };
}

/** A full item code wins, even in a long list. Only sized studs allow a unique partial code. */
export async function onlyStudByCode(words: string, party?: PricedFor | null): Promise<StudItem | null> {
  const code = words.trim().toUpperCase();
  if (!code) return null;
  const options = await searchStuds(words, party);
  const exact = options.filter(({ value }) => value.sku_code.toUpperCase() === code);
  if (exact.length) return exact.length === 1 ? exact[0]!.value : null;
  if (options.length === SHOWN) return null; // cut short: there may be others
  const found = options.filter(({ value }) => value.sku_code.includes(code));
  return found.length === 1 && isStud(found[0]!.value) ? found[0]!.value : null;
}

export const openLots = (customerId: string): Promise<JobWorkLot[]> =>
  cloudOrCache(`/api/job-work?customer_id=${customerId}&open=true`, (engine) => engine.cachedOpenLots(customerId));
