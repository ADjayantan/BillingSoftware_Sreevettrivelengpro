import { useEffect, useState } from 'react';
import { api, isDown } from '@/lib/api-client';

interface Found<T> {
  /** The words these are the rows of; null before the first ones come. */
  q: string | null;
  rows: readonly T[];
  said: string | null;
}

/**
 * A Durga screen's list of saved papers, read from the cloud a moment after the typing stops: `rows`, and
 * what to say when there are none. `turn` is raised after a save, so the list shows it.
 */
export function useFound<T>(path: string, q: string, turn: number, words: { needsInternet: string; none: string }): Found<T> {
  const [found, setFound] = useState<Found<T>>({ q: null, rows: [], said: null });
  const { needsInternet, none } = words;
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void api<{ rows: T[] }>(`${path}?${new URLSearchParams({ q: q.trim() }).toString()}`).then((reply) => {
        if (left) return;
        if (reply.ok) setFound({ q: q.trim(), rows: reply.data.rows, said: reply.data.rows.length === 0 ? none : null });
        else setFound((old) => ({ ...old, said: isDown(reply) ? needsInternet : reply.message }));
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [path, q, turn, needsInternet, none]);
  return found;
}
