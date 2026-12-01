'use client';

import { useEffect } from 'react';
import { altLetter, stepIndex } from '@/lib/classic-keys';
import { classicShowing, lookFrom } from '@/lib/device-look';

/**
 * Durga's keys on the Classic menu bar (specs/durga-look.md): Alt + a letter opens its menu or
 * goes (Exit, Backup); arrows move, Esc closes, a letter alone picks in an open menu. A button
 * of the page that claims the same letter (data-alt, Durga's button column) comes first, as in
 * Durga. Works on the bar's own HTML, so the menu itself is not in this script.
 */
export function ClassicKeys() {
  useEffect(() => {
    const bar = (): HTMLElement | null => document.querySelector('.classic-bar');
    const menus = (): HTMLDetailsElement[] => [...(bar()?.querySelectorAll<HTMLDetailsElement>(':scope > details') ?? [])];
    const itemsOf = (menu: HTMLDetailsElement): HTMLAnchorElement[] => [...menu.querySelectorAll<HTMLAnchorElement>('.cm-item')];
    const closeAll = (except?: HTMLDetailsElement): void => {
      for (const menu of menus()) if (menu !== except) menu.open = false;
    };
    const openMenu = (menu: HTMLDetailsElement): void => {
      closeAll(menu);
      menu.open = true;
      itemsOf(menu)[0]?.focus();
    };
    const showing = (): boolean => classicShowing(lookFrom(document.documentElement.dataset.look ?? null), window.innerWidth);

    const onKey = (event: KeyboardEvent): void => {
      if (!showing()) return;
      const letter = altLetter(event);
      if (letter !== null) {
        if (document.querySelector(`main [data-alt="${letter}"]`)) return; // the page's own button
        const target = bar()?.querySelector<HTMLElement>(`:scope > [data-key="${letter}"]`);
        if (!target) return;
        event.preventDefault();
        if (target instanceof HTMLDetailsElement) openMenu(target);
        else target.click();
        return;
      }
      const active = document.activeElement;
      const menu = active?.closest<HTMLDetailsElement>('.classic-bar > details');
      if (!menu?.open) return;
      const items = itemsOf(menu);
      const at = items.findIndex((item) => item === active);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        items[stepIndex(at, event.key === 'ArrowDown' ? 1 : -1, items.length)]?.focus();
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const all = menus();
        const next = all[stepIndex(all.indexOf(menu), event.key === 'ArrowRight' ? 1 : -1, all.length)];
        if (next) openMenu(next);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        menu.open = false;
        menu.querySelector('summary')?.focus();
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && /^[a-z]$/i.test(event.key)) {
        const hit = items.find((item) => item.dataset.key === event.key.toLowerCase());
        if (hit) {
          event.preventDefault();
          hit.click();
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
  }, []);
  return null;
}
