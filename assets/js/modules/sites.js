import { h, emptyState, button } from '../dom.js';
import { uid } from '../lib/util.js';
import { normalizeLink } from '../lib/links.js';
import { timeSince, intervalLabel, lastVisitOf, dueIn, isOverdue, sortSites, duration } from '../lib/visits.js';

function siteForm(initial, onSave, onCancel) {
  const title = h('input', { type: 'text', name: 'title', placeholder: 'Title', value: initial.title || '' });
  const url = h('input', { type: 'text', name: 'url', placeholder: 'https://example.com', value: initial.url || '', required: true });
  const interval = h('input', { type: 'number', name: 'intervalDays', min: '0', step: 'any', placeholder: 'Revisit every N days (blank = no reminder)', value: initial.intervalDays ?? '' , class: 'grow' });
  return h('form', { class: 'form', onsubmit: (e) => {
    e.preventDefault();
    if (!url.value.trim()) return;
    const iv = parseFloat(interval.value);
    onSave({ title: title.value.trim(), url: normalizeLink({ href: url.value }).href, intervalDays: Number.isFinite(iv) && iv > 0 ? iv : null });
  } }, title, url, h('div', { class: 'row' }, interval, h('span', { class: 'muted small' }, 'days')),
  h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary' }, 'Save'), button('Cancel', onCancel)));
}

export default {
  id: 'sites',
  title: 'Site reminders',
  async render(el, ctx) {
    const sites = await ctx.db.getAll('sites');
    const history = ctx.getChromeHistory ? await ctx.getChromeHistory(sites) : { available: false, results: {} };
    const now = Date.now();
    const last = {};
    for (const s of sites) last[s.id] = lastVisitOf(s, history.results[s.id] ?? null);
    let editing = null;

    const update = async (site, patch) => { await ctx.db.put('sites', { ...site, ...patch }); ctx.refresh(); };

    function row(s) {
      if (editing === s.id) return h('li', {}, siteForm(s, (v) => update(s, v), () => { editing = null; draw(); }));
      const lv = last[s.id];
      const left = dueIn(s, lv, now);
      const overdue = isOverdue(s, lv, now);
      const status = left === null ? intervalLabel(s) : overdue ? `overdue by ${duration(left)}` : `due in ${duration(left)}`;
      return h('li', { class: 'site' + (overdue ? ' overdue' : ''), dataset: { id: s.id } },
        h('div', { class: 'grow' },
          h('a', { href: s.url, target: '_blank', rel: 'noopener', onclick: () => update(s, { lastClickAt: Date.now() }) }, s.title || s.url),
          h('div', { class: 'small muted' }, h('span', { class: 'since' }, timeSince(lv, now)), ' · ', status)),
        button('Visited', () => update(s, { lastManualAt: Date.now() }), 'btn small visited-btn'),
        button('Edit', () => { editing = s.id; draw(); }, 'btn link small'),
        button('✕', async () => { await ctx.db.delete('sites', s.id); ctx.refresh(); }, 'btn link small danger'));
    }

    function draw() {
      el.replaceChildren();
      if (editing === 'new') {
        el.append(siteForm({}, async (v) => { await ctx.db.put('sites', { id: uid(), createdAt: Date.now(), lastClickAt: null, lastManualAt: null, ...v }); ctx.refresh(); },
          () => { editing = null; draw(); }));
      }
      if (!sites.length) {
        if (editing !== 'new') el.append(emptyState('Track sites you want to revisit regularly.', button('Add site', () => { editing = 'new'; draw(); }, 'btn primary')));
      } else {
        el.append(h('ul', { class: 'list' }, sortSites(sites, last, now).map(row)));
      }
      if (sites.length && !history.available) {
        el.append(h('p', { class: 'notice history-notice' }, 'Chrome history unavailable' + (history.reason ? ` (${history.reason})` : '') + ' — using link clicks and the Visited button.'));
      }
    }
    ctx.setTools(button('+ Add', () => { editing = 'new'; draw(); }, 'btn small'));
    draw();
  },
};
