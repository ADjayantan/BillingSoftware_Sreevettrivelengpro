// The first load of /billing stays inside 170 KB gzip (CLAUDE.md, performance budget). Zod alone is
// about 30 KB of it: the code the bill screen and its frame load at once may take only *types* from
// src/lib/schemas, and nothing from zod. On 5 Dec 2026 one constant taken from schemas/masters.ts
// by the bill's own code brought Zod in (202.5 KB). Imports inside import() load later, so only the
// static ones are followed.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '../src');
const IMPORTS = /^\s*(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+'([^']+)';/gm;
const name = (file: string): string => relative(SRC, file).split(sep).join('/');

function fileOf(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null;
  if (base === null) return null; // a package
  for (const end of ['', '.ts', '.tsx', `${sep}index.ts`, `${sep}index.tsx`]) {
    if (existsSync(base + end) && statSync(base + end).isFile()) return base + end;
  }
  return null;
}

/** `{ type A, type B }`: names types only, so nothing of the module reaches the browser. */
const typesOnly = (what: string): boolean => {
  const names = /^\{([^}]*)\}$/.exec(what.trim())?.[1];
  return names !== undefined && names.split(',').map((one) => one.trim()).filter(Boolean).every((one) => one.startsWith('type '));
};

/** What the static imports from `entries` bring of Zod: one line per import that does. */
function zodAtFirstLoad(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    // A server action reaches the browser as a reference to call, and a server-only module not at all.
    if (/^\s*'use server';/.test(text) || /^import 'server-only';/m.test(text)) return;
    for (const [, typeWord, what = '', spec = ''] of text.matchAll(IMPORTS)) {
      if (typeWord || typesOnly(what)) continue;
      if (spec === 'zod' || spec.startsWith('zod/')) found.push(`${name(file)} imports zod`);
      const target = fileOf(file, spec);
      if (target === null) continue;
      if (name(target).startsWith('lib/schemas/')) found.push(`${name(file)} takes ${what.trim()} from ${name(target)}`);
      else visit(target);
    }
  };
  for (const entry of entries) visit(join(SRC, entry));
  return found;
}

describe('the first load of /billing', () => {
  it('brings no Zod: the bill screen and its frame take only types from src/lib/schemas', () => {
    expect(zodAtFirstLoad(['app/(app)/billing/page.tsx', 'app/(app)/layout.tsx', 'app/layout.tsx'])).toEqual([]);
  });

  // The check itself: a value taken from a schema is found, a type is not.
  it('finds a value taken from a schema, two files away', () => {
    expect(typesOnly('{ type Customer, type StudItem }')).toBe(true);
    expect(typesOnly('{ NO_PARTY_DETAILS, type Customer }')).toBe(false);
    expect(zodAtFirstLoad(['app/api/customers/route.ts'])).toContain('app/api/customers/route.ts takes { customerInput, customerRow } from lib/schemas/masters.ts');
  });
});
