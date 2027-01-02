import { FindInput } from '@/components/find-input';
import { Icon } from '../icon';

/**
 * One box for everything: a plain form, so it works before any script has loaded. Ctrl+K, the key
 * that opens the Find page, lives with Durga's keys (frame/classic-keys.tsx).
 */
export function FindBox({ className = '' }: { className?: string }) {
  return (
    <form action="/find" role="search" className={`find-box ${className}`}>
      <FindInput scope="all" type="search" name="q" maxLength={60} autoComplete="off" required placeholder="Find a bill, customer or product" aria-label="Find a bill, customer or product" />
      <Icon name="search" />
    </form>
  );
}
