// Where the Classic screens put the cursor after a step (src/components/classic/focus-later.ts). The
// screens ask in the same step as the state that draws the target, often after a reply from the cloud,
// and React may draw after the next frame: on 6 Dec 2026, after Find, the cursor was left on nothing in
// 4 of 30 tries. Played here on a pretend page whose frames the test runs one by one.
import { describe, expect, it } from 'vitest';
import { focusWith, type Cursor } from '@/components/classic/focus-later';

interface Box {
  name: string;
  drawn: boolean;
  disabled: boolean;
}

function pretendPage() {
  let time = 0;
  let waiting: Array<() => void> = [];
  let pressedAt = -1;
  const state = { at: null as Box | null, picked: [] as string[] };
  const cursor: Cursor<Box> = {
    at: () => state.at,
    canTake: (box) => box.drawn && !box.disabled,
    put: (box) => {
      if (box.drawn && !box.disabled) state.at = box;
    },
    nextFrame: (run) => {
      waiting.push(run);
    },
    now: () => time,
    pressedSince: (since) => pressedAt > since,
  };
  const box = (name: string, drawn = true): Box => ({ name, drawn, disabled: false });
  return {
    state,
    cursor,
    box,
    /** One frame: time moves on 16 ms and what waited for it runs. */
    frame(): void {
      time += 16;
      const run = waiting;
      waiting = [];
      for (const one of run) one();
    },
    frames(count: number): void {
      for (let i = 0; i < count; i += 1) this.frame();
    },
    waitingFrames: () => waiting.length,
    /** The person presses a key or the mouse now. */
    press(): void {
      time += 1;
      pressedAt = time;
    },
    ask(target: Box): void {
      focusWith(cursor, () => target, (picked) => state.picked.push(picked.name));
    },
  };
}

describe('focusWith', () => {
  it('puts the cursor on a target already drawn in the next frame, then selects it once', () => {
    const page = pretendPage();
    const newButton = page.box('New');
    page.ask(newButton);
    expect(page.state.at).toBeNull();
    page.frame();
    expect(page.state.at).toBe(newButton);
    expect(page.state.picked).toEqual(['New']);
    page.frames(5);
    expect(page.state.picked).toEqual(['New']);
    expect(page.waitingFrames()).toBe(0);
  });

  it('waits for the target to be drawn: one frame is not always enough', () => {
    const page = pretendPage();
    const newButton = page.box('New', false);
    page.ask(newButton);
    page.frames(2);
    expect(page.state.at).toBeNull();
    newButton.drawn = true;
    page.frame();
    expect(page.state.at).toBe(newButton);
    expect(page.state.picked).toEqual(['New']);
  });

  it('waits while the target is disabled, as every button is while the screen waits for the cloud', () => {
    const page = pretendPage();
    const newButton = page.box('New');
    newButton.disabled = true;
    page.ask(newButton);
    page.frames(3);
    expect(page.state.at).toBeNull();
    newButton.disabled = false;
    page.frame();
    expect(page.state.at).toBe(newButton);
  });

  it('puts it back on the target over a box that took the cursor by itself (autoFocus)', () => {
    const page = pretendPage();
    const amount = page.box('Amount');
    page.ask(amount);
    page.state.at = page.box('Party');
    page.frame();
    expect(page.state.at).toBe(amount);
  });

  it('the newest request wins', () => {
    const page = pretendPage();
    const party = page.box('Party', false);
    const newButton = page.box('New', false);
    page.ask(party);
    page.ask(newButton);
    newButton.drawn = true;
    page.frame();
    party.drawn = true;
    page.frames(10);
    expect(page.state.at).toBe(newButton);
    expect(page.state.picked).toEqual(['New']);
  });

  it('leaves the cursor alone once the person presses a key or the mouse', () => {
    const page = pretendPage();
    const newButton = page.box('New', false);
    page.ask(newButton);
    page.frame();
    page.press();
    newButton.drawn = true;
    page.frames(5);
    expect(page.state.at).toBeNull();
    expect(page.waitingFrames()).toBe(0);
  });

  it('gives up after a second', () => {
    const page = pretendPage();
    const newButton = page.box('New', false);
    page.ask(newButton);
    page.frames(70); // 1.12 s
    expect(page.waitingFrames()).toBe(0);
    newButton.drawn = true;
    page.frame();
    expect(page.state.at).toBeNull();
  });
});
