'use client';

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { altLetter } from '@/lib/classic-keys';
import { desktopBridge } from '@/lib/desktop';
import { classicNow } from '@/lib/device-look';
import { LOGIN_SAY } from '@/lib/login-form';
import { signInByName, type LoginAnswer } from './actions';

type Words = Exclude<LoginAnswer, { go: string }>;

const unchanging = () => () => {};
const onServer = () => null;

/**
 * Durga's Login window (specs/durga-login-plan.md). The server draws it beside the new look's
 * sign-in and CSS shows it on a Classic PC only. The gears come drawn by the server, so no drawing
 * code is loaded for them.
 */
export function ClassicLogin({ next, mark, gear }: { next: string; mark: ReactNode; gear: ReactNode }) {
  const id = useId();
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const userBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const loginButton = useRef<HTMLButtonElement>(null);
  // Only the PC app can close its own window; a browser tab cannot be closed by its page.
  const inProgram = useSyncExternalStore(unchanging, desktopBridge, onServer) !== null;

  // The cursor starts in User Name, as in Durga; never while the new look shows (a phone would open its keyboard).
  useEffect(() => {
    if (classicNow()) userBox.current?.focus();
  }, []);

  /** Words, then the cursor: Password is emptied first, as after Durga's refusal. */
  function answer(words: Words): void {
    flushSync(() => {
      setBusy(false);
      setSay(words.say);
      if (words.focus === 'password') setPassword('');
    });
    ({ user: userBox, password: passwordBox, login: loginButton })[words.focus].current?.focus();
  }

  async function login(): Promise<void> {
    if (sending.current) return;
    if (!user.trim()) return answer({ say: LOGIN_SAY.check, focus: 'user' });
    if (!password) return answer({ say: LOGIN_SAY.check, focus: 'password' });
    if (!navigator.onLine) return answer({ say: LOGIN_SAY.needsInternet, focus: 'login' });
    sending.current = true;
    setBusy(true);
    setSay('');
    const form = new FormData();
    form.set('user', user);
    form.set('password', password);
    form.set('next', next);
    let reply: LoginAnswer;
    try {
      reply = await signInByName(form);
    } catch {
      // The press never reached the server, or its answer never came back.
      reply = { say: LOGIN_SAY.needsInternet, focus: 'login' };
    }
    // Signed in: the buttons stay grey until the next page shows.
    if ('go' in reply) return window.location.replace(reply.go);
    sending.current = false;
    answer(reply);
  }

  function clear(): void {
    if (sending.current) return;
    setUser('');
    setPassword('');
    setSay('');
    userBox.current?.focus();
  }

  function exit(): void {
    if (inProgram) window.close();
  }

  function toPassword(event: ReactKeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    passwordBox.current?.focus();
  }

  // Alt+L, Alt+C, Alt+X: only while this window shows, never behind the new look.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!classicNow()) return;
    const letter = altLetter(event);
    const act = letter === 'l' ? login : letter === 'c' ? clear : letter === 'x' ? exit : null;
    if (!act) return;
    event.preventDefault();
    void act();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  return (
    <div className="clogin-desk">
      <section className="clogin" aria-labelledby={`${id}-title`}>
        <h1 id={`${id}-title`} className="clogin-title">{mark}Login</h1>
        <div className="clogin-body">
          <p className="clogin-band">STUDFLOW</p>
          <div className="clogin-mid">
            <div className="clogin-art">{gear}</div>
            <form
              id={`${id}-form`} className="clogin-box" aria-busy={busy}
              onSubmit={(event) => {
                event.preventDefault();
                void login();
              }}
            >
              <label htmlFor={`${id}-user`}>User Name</label>
              <input
                ref={userBox} id={`${id}-user`} name="user" className="cfield" value={user} maxLength={200}
                autoComplete="username" autoCapitalize="characters" spellCheck={false}
                onChange={(event) => setUser(event.target.value)} onKeyDown={toPassword}
              />
              <label htmlFor={`${id}-password`}>Password</label>
              <input
                ref={passwordBox} id={`${id}-password`} name="password" type="password" className="cfield" value={password} maxLength={200}
                autoComplete="current-password" onChange={(event) => setPassword(event.target.value)}
              />
              <p className="csay" role="alert">{say}</p>
            </form>
          </div>
          <div className="clogin-btns">
            <button
              type="button" className="clogin-btn clogin-exit" aria-disabled={!inProgram}
              title={inProgram ? undefined : LOGIN_SAY.exitInBrowser} onClick={exit}
            >
              E<u>x</u>it
            </button>
            <button type="button" className="clogin-btn clogin-clear" disabled={busy} onClick={clear}>
              <u>C</u>lear
            </button>
            <button ref={loginButton} type="submit" form={`${id}-form`} className="clogin-btn clogin-login" disabled={busy}>
              <u>L</u>ogin
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
