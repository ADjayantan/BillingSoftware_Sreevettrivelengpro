/** Per-tab Find history, newest first. Never hold result records or partially typed keystrokes. */
const KEY = 'studflow-find';
type Term = { scope: string; text: string; count: number };
const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
const match = (value: string) => clean(value).toUpperCase();

function read(): Term[] {
  try {
    const items: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(items)) return [];
    return items.slice(0, 160).filter((item) => item && typeof item.scope === 'string' &&
      typeof item.text === 'string' && item.text.length <= 80 && item.text.trim() &&
      Number.isSafeInteger(item.count) && item.count > 0);
  } catch {
    return [];
  }
}

export function clearFindHistory(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* Storage unavailable. */ }
}

export function rememberFind(scope: string, typed: string): void {
  const text = clean(typed);
  if (!text || text.length > 80) return;
  const all = read();
  const previous = all.find((item) => item.scope === scope && match(item.text) === match(text));
  const entry = { scope, text, count: (previous?.count ?? 0) + 1 };
  let inScope = 0;
  const rest = all.filter((item) => item !== previous && (item.scope !== scope || ++inScope < 24));
  try { sessionStorage.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, 160))); } catch { /* Find still works. */ }
}

/** Keep the latest first, reserve space for two frequent searches, then fill by recency. */
export function findSuggestions(scope: string, typed: string): Term[] {
  const needle = match(typed);
  const [latest, ...rest] = read().filter((item) => item.scope === scope && match(item.text).includes(needle));
  if (!latest) return [];
  const frequent = rest.filter((item) => item.count > 1).sort((a, b) => b.count - a.count).slice(0, 2);
  return [latest, ...frequent, ...rest.filter((item) => !frequent.includes(item))].slice(0, 5);
}
