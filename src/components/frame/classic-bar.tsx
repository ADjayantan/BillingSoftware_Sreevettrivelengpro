import Link from 'next/link';
import { CLASSIC_MENU, mnemonic, type ClassicItem } from './classic-menu';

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

function Item({ item }: { item: ClassicItem }) {
  return (
    <Link href={item.href} className="cm-item" data-key={item.key.toLowerCase()}>
      <Letter label={item.label} letter={item.key} />
    </Link>
  );
}

/**
 * Durga's menu bar, for the Classic look (specs/durga-look.md). Plain HTML from the server: each
 * menu is a <details> of one name, so it opens without a script and only one stays open; a
 * submenu (Durga's Sales, Payment, Delivery Challan) is a <details> of another name inside its
 * menu's list. ClassicKeys adds Durga's keys. Like the rest of the frame it holds no data.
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
              {items.map((entry) =>
                'items' in entry ? (
                  <details key={entry.label} name="classic-sub" className="cm-sub" data-key={entry.key.toLowerCase()}>
                    <summary className="cm-subname">
                      <Letter label={entry.label} letter={entry.key} />
                    </summary>
                    <div className="cm-list">
                      {entry.items.map((item) => <Item key={item.href} item={item} />)}
                    </div>
                  </details>
                ) : (
                  <Item key={entry.href} item={entry} />
                ),
              )}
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
