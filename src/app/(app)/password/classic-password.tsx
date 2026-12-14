'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, isDown } from '@/lib/api-client';
import { altLetter } from '@/lib/classic-keys';
import { PASS_SAY, passwordProblem, whoOf, type SignedIn } from '@/lib/password-form';

/** Where the cursor goes: a box, or the Update button. */
type Place = 'password' | 'confirm' | 'update';

/** Durga's three buttons, the screen's own (ButtonColumn's nine have no Clear), each split at its letter. */
const BUTTONS = [
  { id: 'update', alt: 'u', words: ['', 'U', 'pdate'] },
  { id: 'clear', alt: 'c', words: ['', 'C', 'lear'] },
  { id: 'exit', alt: 'x', words: ['E', 'x', 'it'] },
] as const;
type ButtonId = (typeof BUTTONS)[number]['id'];

/**
 * Durga's User Password Change (specs/durga-password-plan.md, the owner's Way 1): the person signed in types
 * a new password twice and presses Update; the old one is not asked. Her places: the two boxes on the left,
 * User Details (peach) on the right, her pink panel across with Update, Clear and Exit, the hint, her red
 * line and the note under it.
 *
 * Keys: Enter moves New → Confirm → Update and presses Update; Ctrl+Enter is Update from either box; Alt+U,
 * Alt+C and Alt+X press the buttons. The buttons keep their data-alt while grey, so the menu bar leaves
 * those letters to this screen while a change is on its way.
 */
export default function ClassicPassword() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  /** Who is signed in: undefined while asked, null when it could not be read. */
  const [details, setDetails] = useState<SignedIn | null | undefined>(undefined);
  const [say, setSay] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /** One press at a time: two presses can come before React draws the buttons grey. */
  const sending = useRef(false);
  const [cursor, setCursor] = useState<{ place: Place; n: number }>({ place: 'password', n: 0 });
  const newBox = useRef<HTMLInputElement>(null);
  const confirmBox = useRef<HTMLInputElement>(null);
  const updateButton = useRef<HTMLButtonElement>(null);

  // The cursor moves once React has drawn: Update grey while sending takes it only when it is not. A box
  // comes with its words selected, as Tab gives them: a password cannot be seen, so typing replaces it.
  useEffect(() => {
    const target = { password: newBox, confirm: confirmBox, update: updateButton }[cursor.place].current;
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  }, [cursor]);
  const put = (place: Place): void => setCursor((now) => ({ place, n: now.n + 1 }));

  useEffect(() => {
    let open = true;
    void api<SignedIn>('/api/signed-in').then((result) => {
      if (!open) return;
      setDetails(result.ok ? result.data : null);
      if (!result.ok) setSay(isDown(result) ? PASS_SAY.needsInternet : result.message);
    });
    return () => {
      open = false;
    };
  }, []);

  const update = async (): Promise<void> => {
    setNote('');
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setSay(problem.say);
      if (problem.code === 'NOT_MATCHED') setConfirm('');
      put(problem.focus);
      return;
    }
    sending.current = true;
    setBusy(true);
    setSay('');
    const result = await api<{ changed: true }>('/api/password', 'POST', { password, confirm });
    sending.current = false;
    setBusy(false);
    if (result.ok) {
      let who = details ?? null;
      if (!who) {
        const fresh = await api<SignedIn>('/api/signed-in');
        if (fresh.ok) {
          who = fresh.data;
          setDetails(fresh.data);
        }
      }
      setPassword('');
      setConfirm('');
      setSay(PASS_SAY.changed);
      setNote(PASS_SAY.othersOut(whoOf(who)));
      put('password');
    } else if (isDown(result) || result.code === 'TOO_MANY') {
      // Not known to have changed: both kept, to press Update again; it will say.
      setSay(isDown(result) ? PASS_SAY.needsInternet : result.message);
      put('update');
    } else {
      if (result.code === 'SAME_PASSWORD') {
        setPassword('');
        setConfirm('');
      }
      setSay(result.message);
      put('password');
    }
  };

  const press = (id: ButtonId): void => {
    if (sending.current) return;
    if (id === 'update') void update();
    else if (id === 'exit') router.push('/home'); // only an unsaved password is lost
    else {
      setPassword('');
      setConfirm('');
      setSay('');
      setNote('');
      put('password');
    }
  };

  const latest = useRef({ press, put });
  useEffect(() => {
    latest.current = { press, put };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const letter = altLetter(event);
      const button = BUTTONS.find(({ alt }) => alt === letter);
      if (button) {
        event.preventDefault();
        latest.current.press(button.id);
        return;
      }
      if (event.key !== 'Enter' || event.altKey || event.shiftKey || event.metaKey) return;
      const place = event.target instanceof HTMLInputElement ? event.target.dataset.box : undefined;
      if (place !== 'password' && place !== 'confirm') return; // on a button Enter presses it
      event.preventDefault();
      if (event.ctrlKey) latest.current.press('update');
      else latest.current.put(place === 'password' ? 'confirm' : 'update');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shown = (text: string | null | undefined): string => (details === undefined ? '…' : details === null ? '' : (text ?? '—'));
  return (
    <form className="cpass" aria-label="User Password Change" onSubmit={(event) => event.preventDefault()}>
      <div className="cpass-top">
        <div className="cpass-fields">
          {/* For a password manager, whose password this is: what one signs in with. */}
          <input type="text" hidden readOnly autoComplete="username" value={details ? (details.userName ?? details.email ?? '') : ''} />
          <label className="clabel" htmlFor="cpass-new">
            New Password
          </label>
          <input
            id="cpass-new"
            ref={newBox}
            className="cfield"
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            autoCapitalize="off"
            data-box="password"
            readOnly={busy}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <label className="clabel" htmlFor="cpass-confirm">
            Confirm Password
          </label>
          <input
            id="cpass-confirm"
            ref={confirmBox}
            className="cfield"
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            autoCapitalize="off"
            data-box="confirm"
            readOnly={busy}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </div>
        <section className="cbox chead cpass-who" aria-label="User Details">
          <span className="ccap">User Details</span>
          <span>User Name :</span>
          <b>{shown(details?.userName)}</b>
          <span>User Group :</span>
          <b>{shown(details?.group)}</b>
          <span>E-mail :</span>
          <b>{shown(details?.email)}</b>
        </section>
      </div>
      <div className="cbtns" role="group" aria-label="Buttons">
        {BUTTONS.map(({ id, alt, words: [before, letter, after] }) => (
          <button key={id} ref={id === 'update' ? updateButton : undefined} type="button" className="cbtn" disabled={busy} data-alt={alt} onClick={() => press(id)}>
            <span>
              {before}
              <u>{letter}</u>
              {after}
            </span>
          </button>
        ))}
      </div>
      <div className="cpass-foot">
        <span className="cdelhint">{PASS_SAY.hint}</span>
        <p className="csay" role="status">
          {say}
        </p>
        <p className="cnote">{note}</p>
      </div>
    </form>
  );
}
