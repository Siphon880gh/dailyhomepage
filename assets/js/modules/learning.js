import { h, emptyState, button } from '../dom.js';
import { uid, dateKey } from '../lib/util.js';
import { weekTotals, formatMinutes, sortEntries } from '../lib/learning.js';

export default {
  id: 'learning',
  title: 'Learning',
  async render(el, ctx) {
    const entries = await ctx.db.getAll('learning');
    const today = dateKey();
    const topics = [...new Set(entries.map((e) => e.topic))].sort();

    const topic = h('input', { type: 'text', name: 'topic', class: 'grow', placeholder: 'What did you learn?', list: 'learning-topics', required: true });
    const minutes = h('input', { type: 'number', name: 'minutes', min: '1', step: '1', placeholder: 'min', style: 'width:70px', required: true });
    const date = h('input', { type: 'date', name: 'date', value: today, max: today });
    const note = h('input', { type: 'text', name: 'note', class: 'grow', placeholder: 'Note (optional)' });
    const form = h('form', { class: 'form learning-form', onsubmit: async (e) => {
      e.preventDefault();
      const m = parseInt(minutes.value, 10);
      if (!topic.value.trim() || !(m > 0)) return;
      await ctx.db.put('learning', { id: uid(), topic: topic.value.trim(), minutes: m, date: date.value || today, note: note.value.trim(), createdAt: Date.now() });
      ctx.refresh();
    } }, h('div', { class: 'row' }, topic, minutes, date), h('div', { class: 'row' }, note, h('button', { type: 'submit', class: 'btn primary small' }, 'Log')),
    h('datalist', { id: 'learning-topics' }, topics.map((t) => h('option', { value: t }))));

    el.append(form);
    if (!entries.length) { el.append(emptyState('No learning sessions yet. Log what you studied today.')); return; }
    const week = weekTotals(entries, today);
    const max = Math.max(1, ...week.byTopic.map(([, m]) => m));
    el.append(
      h('div', { class: 'learning-week' }, h('strong', { id: 'learning-week-total' }, 'This week: ' + formatMinutes(week.total)),
        week.byTopic.map(([t, m]) => h('div', { class: 'bar-row' }, h('span', { class: 'bar-label small' }, t),
          h('span', { class: 'bar' }, h('span', { class: 'bar-fill', style: `width:${Math.round((m / max) * 100)}%` })),
          h('span', { class: 'small muted' }, formatMinutes(m))))),
      h('h3', {}, 'Recent'),
      h('ul', { class: 'list learning-list' }, sortEntries(entries).slice(0, 8).map((e) => h('li', {},
        h('div', { class: 'grow' }, h('span', {}, e.topic), e.note ? h('span', { class: 'small muted' }, ' — ' + e.note)
          : null, h('div', { class: 'small muted' }, e.date === today ? 'Today' : e.date)),
        h('span', { class: 'small' }, formatMinutes(e.minutes)),
        button('✕', async () => { await ctx.db.delete('learning', e.id); ctx.refresh(); }, 'btn link small danger')))));
  },
};
