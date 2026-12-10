import { useEffect } from 'react';
import { altLetter } from '@/lib/classic-keys';

/**
 * Alt + the letter of a Durga screen's own button (Tax, Finish) presses it. The button says its letter
 * with data-alt, which also keeps the menu bar's menu of that letter shut; the buttons of the column
 * have their own keys (ButtonColumn), so they are left out.
 */
export function useAltButtons(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const letter = altLetter(event);
      if (letter === null) return;
      const button = document.querySelector<HTMLButtonElement>(`main button[data-alt="${letter}"]:not(.cbtn, :disabled)`);
      if (!button) return;
      event.preventDefault();
      button.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
