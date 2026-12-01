import { Brand } from './brand';
import { ClassicYear } from './classic-year';
import { LookSwitch } from './look-switch';
import { Net } from './net';

/** Durga's status bar (specs/durga-look.md): the company, the year, the connection, and the way back to the new look. */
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
      <LookSwitch to="new" className="cs-switch" />
    </footer>
  );
}
