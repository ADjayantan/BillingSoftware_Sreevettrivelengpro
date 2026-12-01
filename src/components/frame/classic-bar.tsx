import Link from 'next/link';
import { CLASSIC_MENU, mnemonic } from './classic-menu';

/** One span: in a flex box, loose text beside the <u> would become items of its own and lose its spaces. */
function Letter({ label, letter }: { label: string; letter: string }) {
  const [before, key, after] = mnemonic(label, letter);
  return (
    <span>
      {before}
      <u>{key}</u>
      {after}
    </span>
  );
}

/**
 * Durga's menu bar, for the Classic look (specs/durga-look.md). Plain HTML from the server: each
 * menu is a <details> of one name, so it opens without a script and only one stays open;
 * ClassicKeys adds Durga's keys. Like the rest of the frame it holds no data.
 */
export function ClassicBar() {
  return (
    <nav className="classic-bar" aria-label="Menu">
      {CLASSIC_MENU.map(({ label, key, items, href }) =>
        items ? (
          <details key={label} name="classic-menu" className="cm" data-key={key.toLowerCase()}>
            <summary className="cm-top">
              <Letter label={label} letter={key} />
            </summary>
            <div className="cm-list">
              {items.map((item) => (
                <Link key={item.href} href={item.href} className="cm-item" data-key={item.key.toLowerCase()}>
                  <Letter label={item.label} letter={item.key} />
                </Link>
              ))}
            </div>
          </details>
        ) : (
          <Link key={label} href={href ?? '/home'} className="cm-top" data-key={key.toLowerCase()}>
            <Letter label={label} letter={key} />
          </Link>
        ),
      )}
    </nav>
  );
}
