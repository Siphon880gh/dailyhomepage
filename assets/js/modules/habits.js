import { h, emptyState, button, iconButton, icon, panelToggle } from '../dom.js';
import { uid, dateKey } from '../lib/util.js';
import { streak, lastNDays, datesByHabit, logId } from '../lib/habits.js';

const dayLabel = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const dayLetter = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' });

// The control the user just toggled gets a one-off "pop" after the re-render.
let lastToggle = null;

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
      lastToggle = done ? null : hb.id + '|' + key;
      if (done) await ctx.db.delete('habitLogs', logId(hb.id, key));
      else await ctx.db.put('habitLogs', { id: logId(hb.id, key), habitId: hb.id, date: key });
      ctx.refresh();
    };

    const name = h('input', { type: 'text', name: 'habit-name', class: 'grow', placeholder: 'New habit, e.g. Stretch 5 min', 'aria-label': 'New habit' });
    const addForm = h('form', { class: 'row habit-add', onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      const order = habits.length;
      await ctx.db.put('habits', { id: uid(), name: name.value.trim(), order, createdAt: Date.now() });
      ctx.refresh();
    } }, name, h('button', { type: 'submit', class: 'btn small' }, icon('plus'), h('span', {}, 'Add habit')));

    function draw() {
      el.replaceChildren();
      if (!habits.length) { ctx.setTools(); el.append(emptyState('Add a daily habit. Check it off each day to grow a streak.', 'target'), addForm); return; }
      const doneToday = habits.filter((hb) => (byHabit.get(hb.id) || new Set()).has(today)).length;
      const all = doneToday === habits.length;
      // Adding habits is rare once set up: the form waits behind the + button.
      addForm.classList.add('settings-panel');
      addForm.hidden = true;
      ctx.setTools(h('span', { class: 'pill' + (all ? ' is-done' : ''), id: 'habits-progress' }, all ? icon('check') : null, `${doneToday}/${habits.length} today`),
        panelToggle('plus', 'New habit', addForm));
      el.append(
        addForm,
        h('div', { class: 'habit-days', 'aria-hidden': 'true' }, week.map((k) => h('span', { class: k === today ? 'is-today' : '' }, dayLetter(k)))),
        h('ul', { class: 'list habits-list' }, [...habits].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((hb) => {
          const dates = byHabit.get(hb.id) || new Set();
          if (editing === hb.id) {
            const input = h('input', { type: 'text', class: 'grow', value: hb.name, 'aria-label': 'Habit name' });
            return h('li', { class: 'editing' }, h('form', { class: 'row grow', onsubmit: async (e) => {
              e.preventDefault();
              await ctx.db.put('habits', { ...hb, name: input.value.trim() || hb.name });
              ctx.refresh();
            } }, input, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'), button('Cancel', () => { editing = null; draw(); }, 'btn small link'),
            button('Delete', async () => {
              for (const k of dates) await ctx.db.delete('habitLogs', logId(hb.id, k));
              await ctx.db.delete('habits', hb.id);
              ctx.refresh();
            }, 'btn small link danger', 'trash')));
          }
          const s = streak(dates, today);
          const done = dates.has(today);
          return h('li', { class: 'habit' + (done ? ' done' : ''), dataset: { id: hb.id } },
            h('label', { class: 'habit-label grow' },
              h('input', { type: 'checkbox', class: 'habit-check' + (lastToggle === hb.id + '|' + today ? ' pop' : ''), checked: done, onchange: () => toggle(hb, today) }),
              h('span', { class: 'habit-name' }, hb.name)),
            h('span', { class: 'streak' + (s ? ' is-hot' : ''), title: s ? `${s}-day streak` : 'No streak yet' }, s ? icon('flame') : null, s ? String(s) : '–'),
            h('span', { class: 'dots' }, week.map((k) => {
              const on = dates.has(k);
              return h('button', { type: 'button', class: 'dot' + (on ? ' on' : '') + (k === today ? ' today' : '') + (lastToggle === hb.id + '|' + k ? ' pop' : ''), title: dayLabel(k), 'aria-label': `${hb.name}, ${dayLabel(k)}`, 'aria-pressed': String(on), onclick: () => toggle(hb, k) });
            })),
            h('div', { class: 'row-actions' }, iconButton('pencil', 'Edit ' + hb.name, () => { editing = hb.id; draw(); }, 'small')));
        })));
    }
    draw();
    lastToggle = null;
  },
};
