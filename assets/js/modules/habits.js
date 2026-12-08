import { h, emptyState, button } from '../dom.js';
import { uid, dateKey } from '../lib/util.js';
import { streak, lastNDays, datesByHabit, logId } from '../lib/habits.js';

export default {
  id: 'habits',
  title: 'Habits',
  async render(el, ctx) {
    const [habits, logs] = await Promise.all([ctx.db.getAll('habits'), ctx.db.getAll('habitLogs')]);
    const today = dateKey();
    const byHabit = datesByHabit(logs);
    const week = lastNDays(today, 7);
    let editing = null;

    const toggle = async (hb, key) => {
      const done = (byHabit.get(hb.id) || new Set()).has(key);
      if (done) await ctx.db.delete('habitLogs', logId(hb.id, key));
      else await ctx.db.put('habitLogs', { id: logId(hb.id, key), habitId: hb.id, date: key });
      ctx.refresh();
    };

    const name = h('input', { type: 'text', name: 'habit-name', class: 'grow', placeholder: 'New habit' });
    const addForm = h('form', { class: 'row habit-add', onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return;
      const order = habits.length;
      await ctx.db.put('habits', { id: uid(), name: name.value.trim(), order, createdAt: Date.now() });
      ctx.refresh();
    } }, name, h('button', { type: 'submit', class: 'btn small' }, '+ Habit'));

    function draw() {
      el.replaceChildren();
      if (!habits.length) { el.append(emptyState('No habits yet. Add one to start a streak.'), addForm); return; }
      const doneToday = habits.filter((hb) => (byHabit.get(hb.id) || new Set()).has(today)).length;
      ctx.setTools(h('span', { class: 'small muted', id: 'habits-progress' }, `${doneToday}/${habits.length} today`));
      el.append(h('ul', { class: 'list habits-list' }, [...habits].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((hb) => {
        const dates = byHabit.get(hb.id) || new Set();
        if (editing === hb.id) {
          const input = h('input', { type: 'text', class: 'grow', value: hb.name });
          return h('li', {}, h('form', { class: 'row grow', onsubmit: async (e) => {
            e.preventDefault();
            await ctx.db.put('habits', { ...hb, name: input.value.trim() || hb.name });
            ctx.refresh();
          } }, input, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'), button('Cancel', () => { editing = null; draw(); }, 'btn small'),
          button('Delete', async () => {
            for (const k of dates) await ctx.db.delete('habitLogs', logId(hb.id, k));
            await ctx.db.delete('habits', hb.id);
            ctx.refresh();
          }, 'btn small danger')));
        }
        const s = streak(dates, today);
        return h('li', { class: 'habit' + (dates.has(today) ? ' done' : ''), dataset: { id: hb.id } },
          h('input', { type: 'checkbox', class: 'habit-check', checked: dates.has(today), 'aria-label': 'Done today: ' + hb.name, onchange: () => toggle(hb, today) }),
          h('span', { class: 'grow' }, hb.name),
          h('span', { class: 'streak small', title: 'Current streak' }, s ? `🔥 ${s}` : '—'),
          h('span', { class: 'dots' }, week.map((k) => h('button', { type: 'button', class: 'dot' + (dates.has(k) ? ' on' : ''), title: k, onclick: () => toggle(hb, k) }))),
          button('Edit', () => { editing = hb.id; draw(); }, 'btn link small'));
      })), addForm);
    }
    draw();
  },
};
