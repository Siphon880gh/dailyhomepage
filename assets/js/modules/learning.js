import { h, emptyState, button, iconButton, field, icon, disclosure } from '../dom.js';
import { uid, dateKey } from '../lib/util.js';
import { weekTotals, formatMinutes, sortEntries } from '../lib/learning.js';

const RECENT = 3;
let showAll = false; // survives re-renders this session

export default {
  id: 'learning',
  title: 'Learning',
  async render(el, ctx) {
    const entries = await ctx.db.getAll('learning');
    const today = dateKey();
    const topics = [...new Set(entries.map((e) => e.topic))].sort();

    // The common case is one row: topic, minutes, Log. Day and note are behind "More options".
    const topic = h('input', { type: 'text', name: 'topic', class: 'grow', placeholder: 'What did you study?', 'aria-label': 'What did you study?', list: 'learning-topics', required: true });
    const minutes = h('input', { type: 'number', name: 'minutes', class: 'minutes-input', min: '1', step: '1', placeholder: 'Min', 'aria-label': 'Minutes', inputmode: 'numeric', required: true });
    const date = h('input', { type: 'date', name: 'date', value: today, max: today });
    const note = h('input', { type: 'text', name: 'note', placeholder: 'Optional' });
    const form = h('form', { class: 'learning-form', onsubmit: async (e) => {
      e.preventDefault();
      const m = parseInt(minutes.value, 10);
      if (!topic.value.trim()) { topic.focus(); return; }
      if (!(m > 0)) { minutes.focus(); return; }
      await ctx.db.put('learning', { id: uid(), topic: topic.value.trim(), minutes: m, date: date.value || today, note: note.value.trim(), createdAt: Date.now() });
      ctx.refresh();
    } },
    h('div', { class: 'row learn-row' }, topic, minutes, h('button', { type: 'submit', class: 'btn primary small' }, 'Log')),
    disclosure('More options', h('div', { class: 'form-grid form-grid-learn2' }, field('Day', date), field('Note', note))),
    h('datalist', { id: 'learning-topics' }, topics.map((t) => h('option', { value: t }))));

    el.append(form);
    if (!entries.length) { el.append(emptyState('Log what you study and see your week add up.', 'book')); return; }
    const week = weekTotals(entries, today);
    const max = Math.max(1, ...week.byTopic.map(([, m]) => m));
    const sorted = sortEntries(entries);
    const recent = showAll ? sorted.slice(0, 20) : sorted.slice(0, RECENT);
    el.append(
      h('div', { class: 'learning-week' },
        h('strong', { id: 'learning-week-total', class: 'week-total' }, 'This week: ' + formatMinutes(week.total)),
        h('ul', { class: 'bars' }, week.byTopic.map(([t, m], i) => h('li', { class: 'bar-row', style: `--i:${i}` }, h('span', { class: 'bar-label' }, t),
          h('span', { class: 'bar', role: 'presentation' }, h('span', { class: 'bar-fill', style: `--pct:${(m / max).toFixed(3)}` })),
          h('span', { class: 'bar-value' }, formatMinutes(m)))))),
      h('h3', { class: 'group-title' }, 'Recent sessions'),
      h('ul', { class: 'list learning-list' }, recent.map((e) => h('li', {},
        h('div', { class: 'grow' }, h('span', { class: 'entry-topic' }, e.topic), e.note ? h('span', { class: 'entry-note' }, e.note) : null,
          h('div', { class: 'meta' }, e.date === today ? 'Today' : new Date(e.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))),
        h('span', { class: 'entry-min' }, formatMinutes(e.minutes)),
        h('div', { class: 'row-actions' }, iconButton('trash', 'Delete ' + e.topic + ' session', async () => { await ctx.db.delete('learning', e.id); ctx.refresh(); }, 'small danger'))))),
      sorted.length > RECENT
        ? button(showAll ? 'Show fewer' : `Show all ${Math.min(sorted.length, 20)}`, () => { showAll = !showAll; ctx.refresh(); }, 'btn small link show-more', showAll ? null : 'chevronDown')
        : null);
  },
};
