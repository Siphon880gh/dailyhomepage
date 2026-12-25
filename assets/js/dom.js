// Tiny DOM helpers.
import { icon } from './icons.js';

export { icon };

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Empty state that points to the next action.
// Pass an icon name as the first action argument to show a leading icon.
export function emptyState(text, ...actions) {
  let name = null;
  if (typeof actions[0] === 'string') name = actions.shift();
  return h('div', { class: 'state-empty' },
    name ? h('span', { class: 'state-empty-icon' }, icon(name)) : null,
    h('div', { class: 'state-empty-body' },
      h('p', {}, text),
      actions.length ? h('div', { class: 'row' }, actions) : null));
}

// Text button, optionally with a leading icon.
export function button(label, onclick, cls = 'btn', iconName = null) {
  return h('button', { type: 'button', class: cls, onclick },
    iconName ? icon(iconName) : null, iconName ? h('span', {}, label) : label);
}

// Icon-only button: the label is the accessible name and the tooltip.
export function iconButton(name, label, onclick, cls = '', attrs = {}) {
  return h('button', { type: 'button', class: ('btn icon-btn ' + cls).trim(), 'aria-label': label, title: label, onclick, ...attrs }, icon(name));
}

// Visible label wrapped around a form control.
export function field(label, control, cls = '') {
  return h('label', { class: ('field ' + cls).trim() }, h('span', { class: 'field-label' }, label), control);
}

// Progressive disclosure: an icon button in the card header that shows/hides a panel.
// Keeps aria-expanded in sync, focuses the panel's first field on open, and reports changes.
export function panelToggle(iconName, label, panel, onToggle = null, cls = '') {
  const sync = () => {
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    btn.classList.toggle('is-on', !panel.hidden);
  };
  const btn = iconButton(iconName, label, () => {
    panel.hidden = !panel.hidden;
    sync();
    if (!panel.hidden) { const f = panel.querySelector('input, select, textarea'); if (f) f.focus(); }
    if (onToggle) onToggle(!panel.hidden);
  }, cls);
  sync();
  return btn;
}

export function settingsToggle(panel, label) {
  return panelToggle('sliders', label, panel);
}

// Info (i) button. Opens one explanation popover; opening another closes this one.
export function infoButton(label, text, cls = '', popoverClass = '') {
  return iconButton('info', label, (e) => {
    openPopover(e.currentTarget, h('p', { class: 'note-popover-text' }, text),
      { label, className: 'note-popover' + (popoverClass ? ' ' + popoverClass : '') });
  }, cls, { 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
}

// Segmented control (radio group): options [{ value, label }]; arrow keys move between options.
// `info`, when set, puts an (i) inline after the label.
export function segmented(label, options, value, onChange, info = '') {
  const wrap = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label });
  let current = value;
  const btns = options.map((o) => h('button', {
    type: 'button', role: 'radio', class: 'segmented-option', dataset: { value: String(o.value) },
    title: o.title || null, onclick: () => select(o.value, true),
  }, o.label));
  function select(v, user) {
    current = v;
    btns.forEach((b) => {
      const on = b.dataset.value === String(v);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && user) b.focus();
    });
    if (user) onChange(v);
  }
  wrap.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => String(o.value) === String(current));
    select(options[(i + step + options.length) % options.length].value, true);
  });
  wrap.append(...btns);
  select(value, false);
  const name = h('span', { class: 'customize-label' }, label);
  const lead = info
    ? h('span', { class: 'segmented-label' }, name, infoButton('About ' + label, info, 'segmented-info'))
    : name;
  return h('div', { class: 'segmented-field' }, lead, wrap);
}

// Native <details> disclosure with a rotating chevron.
export function disclosure(summary, ...content) {
  return h('details', { class: 'disclosure' },
    h('summary', {}, h('span', {}, summary), icon('chevronDown', 'disclosure-chevron')),
    h('div', { class: 'disclosure-body' }, content));
}

/**
 * Floating menu anchored to a trigger (shared by news pin menu and checker row menu).
 * @param {HTMLElement} trigger
 * @param {{ label: string, icon?: string, onclick?: () => void, disabled?: boolean, danger?: boolean }[]} items
 * @returns {() => void} close function
 */
export function openPopoverMenu(trigger, items) {
  const menu = h('div', { class: 'popover-menu', role: 'menu' },
    ...items.map((item, i) => h('button', {
      type: 'button',
      role: 'menuitem',
      class: 'popover-menu-item' + (item.danger ? ' danger' : ''),
      disabled: item.disabled || false,
      tabindex: i === 0 ? '0' : '-1',
      onclick: () => { if (!item.disabled) item.onclick?.(); close(); },
    }, ...(item.icon ? [icon(item.icon)] : []), h('span', { class: 'popover-menu-label' }, item.label))));

  // Inside an open modal <dialog>, append there so the menu shows above it (dialogs sit in the top layer).
  (trigger.closest('dialog[open]') || document.body).append(menu);
  const rect = trigger.getBoundingClientRect();
  menu.style.top = (rect.bottom + 6) + 'px';
  menu.style.right = (window.innerWidth - rect.right) + 'px';

  const buttons = [...menu.querySelectorAll('[role="menuitem"]')];
  const focusAt = (idx) => {
    buttons.forEach((b, i) => { b.tabIndex = i === idx ? 0 : -1; });
    buttons[idx]?.focus();
  };

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    menu.remove();
    document.removeEventListener('click', onDoc, true);
    document.removeEventListener('keydown', onKey, true);
    trigger.focus({ preventScroll: true });
  };

  const onDoc = (e) => { if (!menu.contains(e.target) && e.target !== trigger) close(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    const i = buttons.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt((i + 1 + buttons.length) % buttons.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); focusAt((i - 1 + buttons.length) % buttons.length); }
  };

  setTimeout(() => document.addEventListener('click', onDoc, true), 0);
  document.addEventListener('keydown', onKey, true);
  focusAt(0);
  return close;
}

/** Non-menu popover (e.g. a note) anchored under `trigger`, kept inside the viewport.
 *  Closes on outside click, Escape, or a second click on the trigger; follows it on scroll.
 *  Pass `point` to anchor at a click position inside the trigger. Returns close().
 *  `nested` stacks on the popover already open instead of replacing it. */
const popoverStack = [];

export function openPopover(trigger, content, { label = '', className = '', point = null, nested = false } = {}) {
  // One popover at a time, unless this one is stacked on the one already open.
  if (!nested) while (popoverStack.length) popoverStack[popoverStack.length - 1](false);
  const pop = h('div', { class: 'popover' + (className ? ' ' + className : ''), role: 'dialog', 'aria-label': label || null, tabindex: '-1' }, content);
  // Inside an open modal <dialog>, append there so the popover shows above it (dialogs sit in the top layer).
  (trigger.closest('dialog[open]') || document.body).append(pop);
  // `point` ({ x, y } in viewport px) anchors at a click spot instead of under the whole trigger.
  const r0 = trigger.getBoundingClientRect();
  const offset = point ? { x: point.x - r0.left, y: point.y - r0.top } : null;
  const place = () => {
    const tr = trigger.getBoundingClientRect();
    const rect = offset
      ? { left: tr.left + offset.x, top: tr.top + offset.y, bottom: tr.top + offset.y, width: 0 }
      : tr;
    const margin = 8;
    const w = pop.offsetWidth;
    const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - margin);
    const below = rect.bottom + 6;
    const fitsBelow = below + pop.offsetHeight + margin <= window.innerHeight;
    pop.style.left = left + 'px';
    pop.style.top = (fitsBelow ? below : Math.max(margin, rect.top - 6 - pop.offsetHeight)) + 'px';
  };
  place();
  trigger.setAttribute('aria-expanded', 'true');

  let closed = false;
  const close = (refocus = true) => {
    if (closed) return;
    closed = true;
    const i = popoverStack.indexOf(close);
    const above = i >= 0 ? popoverStack.splice(i).slice(1) : [];
    for (let j = above.length - 1; j >= 0; j--) above[j](false);
    pop.remove();
    if (trigger.isConnected) trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onDoc, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onScroll);
    if (refocus && trigger.isConnected) trigger.focus({ preventScroll: true });
  };
  const eventEl = (e) => (e.target instanceof Element ? e.target : e.target && e.target.parentElement);
  const onDoc = (e) => {
    const el = eventEl(e);
    if (!el) { close(false); return; }
    if (pop.contains(el)) return;
    // A click inside a popover opened on top of this one belongs to that popover.
    const host = el.closest('.popover');
    if (host && host !== pop && popoverStack[popoverStack.length - 1] !== close) return;
    // A second click on the trigger only closes; links/buttons inside it still work.
    const inner = el.closest('a, button');
    if (trigger.contains(el) && (!inner || inner === trigger)) { e.stopPropagation(); e.preventDefault(); }
    close(false);
  };
  // Only the top popover takes Escape, so a stacked one closes before the one under it.
  const onKey = (e) => {
    if (e.key !== 'Escape' || popoverStack[popoverStack.length - 1] !== close) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  // Follow the trigger while the page scrolls; close if it leaves the DOM (re-render).
  const onScroll = () => { if (!trigger.isConnected) close(false); else place(); };
  popoverStack.push(close);
  // Skip if already closed (e.g. Esc right away), otherwise the stale listener would swallow the next click on the trigger.
  setTimeout(() => { if (!closed) document.addEventListener('click', onDoc, true); }, 0);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll);
  document.addEventListener('keydown', onKey, true);
  return close;
}
