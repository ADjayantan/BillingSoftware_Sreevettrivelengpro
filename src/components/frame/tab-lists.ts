// Keep focus on the original form control. Opening a native showPicker() consumes
// the next Tab, and changing a select on each arrow can erase dependent fields.
let tabbing = false;
export const arrivingByTab = () => tabbing;

type Control = HTMLSelectElement | HTMLInputElement;

export function installTabLists(): () => void {
  let owner: Control | null = null;
  let choices: HTMLOptionElement[] = [];
  let active = -1;
  const list = document.createElement('ul');
  list.id = 'keyboard-choices';
  // Scrollable lists are a separate Tab stop in Chromium unless explicitly skipped.
  list.tabIndex = -1;
  list.setAttribute('role', 'listbox');
  list.className = 'fixed z-[999] m-0 overflow-auto border border-[#3978ae] bg-white p-0 text-left text-[15px] text-black shadow-md';

  function close() {
    if (owner) {
      owner.removeAttribute('aria-controls');
      owner.removeAttribute('aria-expanded');
      owner.removeAttribute('aria-activedescendant');
    }
    owner = null;
    list.remove();
    list.replaceChildren();
    choices = [];
    active = -1;
  }

  function highlight(index: number) {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    const row = list.children[active] as HTMLElement | undefined;
    if (!row) return;
    row.setAttribute('aria-selected', 'true');
    owner?.setAttribute('aria-activedescendant', row.id);
    if (row.offsetTop < list.scrollTop || row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    }
  }

  function commit() {
    const input = owner;
    const choice = choices[active];
    close();
    if (!choice || !input || !input.isConnected || input.matches(':disabled') || input.value === choice.value) return;
    if (input instanceof HTMLSelectElement) {
      if (choice.closest('select') !== input) return;
      input.value = choice.value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // A datalist still accepts free text. Notify its controlled input as on a native pick.
      input.select();
      input.setRangeText(choice.value, 0, input.value.length, 'end');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function open(input: Control) {
    close();
    if (input.matches(':disabled, [data-tab-list], [aria-controls]')) return;
    if (input instanceof HTMLSelectElement && (input.multiple || input.size > 1)) return;
    if (input instanceof HTMLInputElement && input.readOnly) return;
    const options = input instanceof HTMLSelectElement ? input.options : input.list?.options;
    if (!options) return;
    choices = [...options].filter((option) => !option.hidden && !option.matches(':disabled'));
    if (!choices.length) return;
    owner = input;
    place(input);
    choices.forEach((option, index) => {
      const row = document.createElement('li');
      row.id = list.id + '-' + index;
      row.setAttribute('role', 'option');
      row.className = 'cursor-pointer px-2 py-1 wrap-anywhere hover:bg-blue-100 aria-selected:bg-[#1463a1] aria-selected:text-white';
      const label = option.label || option.value;
      row.textContent = input instanceof HTMLInputElement && label !== option.value ? option.value + ' · ' + label : label;
      row.onmousedown = (event) => event.preventDefault();
      row.onclick = () => { highlight(index); commit(); };
      list.append(row);
    });
    (input.closest('dialog') ?? document.body).append(list);
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', list.id);
    highlight(choices.findIndex((option) => option.value === input.value));
  }

  function place(input: Control) {
    const rect = input.getBoundingClientRect();
    const below = innerHeight - rect.bottom - 6;
    const above = below < Math.min(155, choices.length * 32) && rect.top > below;
    const width = Math.min(innerWidth - 12, Math.max(rect.width, 190));
    Object.assign(list.style, {
      left: Math.max(6, Math.min(rect.left, innerWidth - width - 6)) + 'px', width: width + 'px',
      top: above ? 'auto' : rect.bottom + 'px', bottom: above ? innerHeight - rect.top + 'px' : 'auto',
      maxHeight: Math.min(230, above ? rect.top - 6 : below) + 'px',
    });
  }

  function onKey(event: KeyboardEvent) {
    const input = event.target;
    tabbing = event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey;
    if (event.key === 'Tab') {
      if (owner && owner === input) commit();
      return;
    }
    if (!owner || owner !== input) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return close();
    const key = event.key;
    if (key === 'Enter' || (key === ' ' && input instanceof HTMLSelectElement)) {
      event.preventDefault();
      commit();
    } else if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      highlight((active < 0 ? key === 'ArrowDown' ? 0 : choices.length - 1 : active + (key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length);
    } else if (key !== 'Shift') close(); // native typing and shortcuts
  }
  function onFocus(event: FocusEvent) {
    const input = event.target;
    if (tabbing && (input instanceof HTMLSelectElement || input instanceof HTMLInputElement && input.list)) open(input);
  }
  function release() { tabbing = false; }
  function pointer(event: Event) {
    release();
    if (owner && !list.contains(event.target as Node)) close();
  }
  function blur() { release(); close(); }
  function onScroll(event: Event) {
    if (!owner || event.target === list) return;
    const rect = owner.getBoundingClientRect();
    if (!owner.isConnected || rect.top >= innerHeight || rect.bottom <= 0) close();
    else place(owner);
  }
  const abort = new AbortController();
  const capture = { capture: true, signal: abort.signal };
  document.addEventListener('keydown', onKey, capture);
  document.addEventListener('keyup', release, capture);
  document.addEventListener('focusin', onFocus, capture);
  document.addEventListener('focusout', close, capture);
  document.addEventListener('pointerdown', pointer, capture);
  document.addEventListener('scroll', onScroll, capture);
  // Element blur fires between Tab and focusin. Only reset tabbing on window blur.
  window.addEventListener('blur', blur, { signal: abort.signal });
  window.addEventListener('resize', close, capture);
  return () => { abort.abort(); blur(); };
}
