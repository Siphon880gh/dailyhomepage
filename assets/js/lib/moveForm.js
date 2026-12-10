import { h, field, button } from '../dom.js';

// Explicit Save/Cancel keeps opening the destination picker from moving anything.
export function moveForm(groups, currentId, label, onMove, onCancel) {
  const select = h('select', { 'aria-label': label, name: 'destination' },
    ...groups.map((g) => h('option', { value: g.id, selected: g.id === currentId }, g.name)));
  const form = h('form', { class: 'form move-form', onsubmit: async (e) => {
    e.preventDefault();
    if (select.value === currentId) { onCancel(); return; }
    await onMove(select.value);
  } }, field(label, select), h('div', { class: 'row form-actions' },
    h('button', { type: 'submit', class: 'btn small primary' }, 'Move'),
    button('Cancel', onCancel, 'btn small link')));
  requestAnimationFrame(() => { if (select.isConnected) select.focus(); });
  return form;
}
