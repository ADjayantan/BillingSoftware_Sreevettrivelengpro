'use client';

import { installTabLists } from './tab-lists';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { altLetter, appKey, stepIndex } from '@/lib/classic-keys';

/**
 * Durga's keys on the Classic menu bar (specs/durga-look.md), on every device
 * (specs/durga-everywhere-plan.md): Alt + a letter opens its menu or goes (Exit, Backup), and again
 * opens the next menu of that letter (Durga's two report menus); arrows move, → and ← open and close
 * a submenu, Esc closes, a letter alone picks in an open list. A button of the page that claims the
 * same letter (data-alt, Durga's button column) comes first, as in Durga. Works on the bar's own
 * HTML, so the menu itself is not in this script.
 *
 * The two keys of the whole app are here too: Ctrl+K opens the Find page, and Alt+N starts a new
 * bill when neither the page nor the bar has an N of its own.
 */
export function ClassicKeys() {
  const router = useRouter();
  useEffect(installTabLists, []);
  useEffect(() => {
    const bar = (): HTMLElement | null => document.querySelector('.classic-bar');
    const menus = (): HTMLDetailsElement[] => [...(bar()?.querySelectorAll<HTMLDetailsElement>(':scope > details') ?? [])];
    // A list's links and the names of its submenus, in order.
    const entriesOf = (list: HTMLDetailsElement): HTMLElement[] =>
      [...list.querySelectorAll<HTMLElement>(':scope > .cm-list > .cm-item, :scope > .cm-list > details > summary')];
    const closeAll = (except?: HTMLDetailsElement): void => {
      for (const menu of bar()?.querySelectorAll('details') ?? []) if (menu !== except) menu.open = false;
    };
    const openList = (list: HTMLDetailsElement): void => {
      list.open = true;
      entriesOf(list)[0]?.focus();
    };
    const openMenu = (menu: HTMLDetailsElement): void => {
      closeAll(menu);
      openList(menu);
    };
    const onKey = (event: KeyboardEvent): void => {
      const app = appKey(event);
      if (app === '/find') {
        event.preventDefault();
        router.push('/find');
        return;
      }
      const letter = altLetter(event);
      if (letter !== null) {
        if (document.querySelector(`main [data-alt="${letter}"]`)) return; // the page's own button
        const all = [...(bar()?.querySelectorAll<HTMLElement>(`:scope > [data-key="${letter}"]`) ?? [])];
        const target = all[(all.findIndex((menu) => menu instanceof HTMLDetailsElement && menu.open) + 1) % all.length];
        if (!target) {
          // A screen's own New (useAltN) may hear the key after this listener: it goes first.
          if (app === '/billing') {
            setTimeout(() => {
              if (!event.defaultPrevented) router.push('/billing');
            });
          }
          return;
        }
        event.preventDefault();
        if (target instanceof HTMLDetailsElement) openMenu(target);
        else target.click();
        return;
      }
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return;
      // The list in hand: the one holding the focused entry, else the menu whose name has the focus.
      const list = (active.closest('.cm-list')?.parentElement ?? active.closest('.classic-bar > details')) as HTMLDetailsElement | null;
      if (!list?.open) return;
      const entries = entriesOf(list);
      const sub = active.parentElement !== list && active.parentElement instanceof HTMLDetailsElement ? active.parentElement : null;
      const key = event.key;
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        entries[stepIndex(entries.indexOf(active), key === 'ArrowDown' ? 1 : -1, entries.length)]?.focus();
      } else if (key === 'ArrowRight' && sub) {
        event.preventDefault();
        openList(sub);
      } else if (key === 'Escape' || (key === 'ArrowLeft' && list.parentElement?.matches('.cm-list'))) {
        event.preventDefault();
        list.open = false;
        list.querySelector('summary')?.focus();
      } else if (key === 'ArrowRight' || key === 'ArrowLeft') {
        event.preventDefault();
        const all = menus();
        const next = all[stepIndex(all.indexOf(list.closest('.classic-bar > details') as HTMLDetailsElement), key === 'ArrowRight' ? 1 : -1, all.length)];
        if (next) openMenu(next);
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && /^[a-z]$/i.test(key)) {
        const hit = entries.find((entry) => (entry.dataset.key ?? entry.parentElement?.dataset.key) === key.toLowerCase());
        if (hit) {
          event.preventDefault();
          if (hit.parentElement !== list && hit.parentElement instanceof HTMLDetailsElement) openList(hit.parentElement);
          else hit.click();
        }
      }
    };
    // A click elsewhere closes the open menu; choosing an item closes it too.
    const onPointer = (event: PointerEvent): void => {
      if (!(event.target instanceof Element && event.target.closest('.classic-bar'))) closeAll();
    };
    const onClick = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest('.cm-item')) closeAll();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('click', onClick);
    };
  }, [router]);
  return null;
}
