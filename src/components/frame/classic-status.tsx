import { SignOut } from '@/components/sign-out';
import { Brand } from './brand';
import { ClassicYear } from './classic-year';
import { Net } from './net';

/**
 * Durga's status bar (specs/durga-look.md): the company, the year, the connection, and Sign out,
 * which every device always has in sight here (specs/sign-out-plan.md, specs/durga-everywhere-plan.md).
 */
export function ClassicStatus() {
  return (
    <footer className="classic-status">
      <span className="cs-cell">
        <Brand />
      </span>
      <span className="cs-cell">
        <ClassicYear />
      </span>
      <Net className="cs-cell" />
      <span className="flex-1" />
      <SignOut className="cs-out">Sign out</SignOut>
    </footer>
  );
}
