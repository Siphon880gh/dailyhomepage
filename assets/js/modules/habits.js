import { h, emptyState, button, iconButton, icon, panelToggle } from '../dom.js';
import { uid, dateKey, addDays as addDaysKey } from '../lib/util.js';
import {
  lastNDays, datesByHabit, logId, INTERVAL_OPTIONS, habitInterval, intervalLabel, frameIndex, frameRuns, doneFrames, frameStreak,
} from '../lib/habits.js';

const dayLabel = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const dayLetter = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' });

const shortDay = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });

// The control the user just toggled gets a one-off "pop" after the re-render.
let lastToggle = null;

function intervalSelect(value, label) {
  const sel = h('select', { class: 'habit-interval', 'aria-label': label },
    ...INTERVAL_OPTIONS.map((n) => h('option', { value: String(n) }, intervalLabel(n))));
  sel.value = String(value);
  return sel;
}

// Frames start counting from this day; legacy habits fall back to their creation day.
const anchorOf = (hb) => hb.anchorDate || (hb.createdAt ? dateKey(new Date(hb.createdAt)) : '2026-01-01');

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
    const newInterval = intervalSelect(1, 'How often');
    const addForm = h('form', { class: 'row habit-add', onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      const order = habits.length;
      await ctx.db.put('habits', { id: uid(), name: name.value.trim(), order, createdAt: Date.now(), intervalDays: Number(newInterval.value), anchorDate: today });
      ctx.refresh();
    } }, name, newInterval, h('button', { type: 'submit', class: 'btn small' }, icon('plus'), h('span', {}, 'Add habit')));

    function draw() {
      el.replaceChildren();
      if (!habits.length) { ctx.setTools(); el.append(emptyState('Add a habit, daily or every few days. Check it off to grow a streak.', 'target'), addForm); return; }
      // Interval habits count as done today when anything in the current frame is checked.
      const coveredToday = (hb) => {
        const n = habitInterval(hb);
        const dates = byHabit.get(hb.id) || new Set();
        if (n === 1) return dates.has(today);
        return doneFrames(dates, anchorOf(hb), n).has(frameIndex(today, anchorOf(hb), n));
      };
      const doneToday = habits.filter(coveredToday).length;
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
            const every = intervalSelect(habitInterval(hb), 'How often');
            return h('li', { class: 'editing' }, h('form', { class: 'row grow habit-edit', onsubmit: async (e) => {
              e.preventDefault();
              const n = Number(every.value);
              const changed = n !== habitInterval(hb);
              // A new interval starts its first frame today.
              await ctx.db.put('habits', { ...hb, name: input.value.trim() || hb.name, intervalDays: n, anchorDate: changed ? today : anchorOf(hb) });
              ctx.refresh();
            } }, input, every, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'), button('Cancel', () => { editing = null; draw(); }, 'btn small link'),
            button('Delete', async () => {
              for (const k of dates) await ctx.db.delete('habitLogs', logId(hb.id, k));
              await ctx.db.delete('habits', hb.id);
              ctx.refresh();
            }, 'btn small link danger', 'trash')));
          }
          const n = habitInterval(hb);
          const anchor = anchorOf(hb);
          const frames = n > 1 ? doneFrames(dates, anchor, n) : null;
          const curFrame = n > 1 ? frames.get(frameIndex(today, anchor, n)) : null;
          const s = frameStreak(dates, today, anchor, n);
          const done = n === 1 ? dates.has(today) : !!curFrame;
          // Checked on another day of this frame: today is covered, so the checkbox shows done but is locked.
          const coveredElsewhere = n > 1 && done && !dates.has(today);
          const streakTitle = !s ? 'No streak yet'
            : n === 1 ? `${s}-day streak`
              : `${s} ${s === 1 ? 'stretch' : 'stretches'} of ${n} days in a row`;

          const dotFor = (k, col) => {
            const on = dates.has(k);
            const fr = n > 1 ? frames.get(frameIndex(k, anchor, n)) : null;
            const covered = !on && !!fr;
            const label = `${hb.name}, ${dayLabel(k)}` + (covered ? ` (covered by ${fr.map(shortDay).join(', ')})` : '');
            return h('button', {
              type: 'button',
              class: 'dot' + (on ? ' on' : '') + (covered ? ' is-covered' : '') + (k === today ? ' today' : '') + (lastToggle === hb.id + '|' + k ? ' pop' : ''),
              style: `grid-column: ${col + 1}`,
              title: covered ? `${dayLabel(k)}: already done ${fr.map(shortDay).join(', ')} in this ${n}-day stretch` : dayLabel(k),
              'aria-label': label, 'aria-pressed': String(on), disabled: covered,
              onclick: () => toggle(hb, k),
            });
          };
          // Frame outlines sit under the dots in the same 7-column grid, so day columns stay aligned with the header.
          const frameEls = n > 1
            ? frameRuns(week, anchor, n).map((r) => h('span', {
              class: 'dot-frame'
                + (r.start === 0 && frameIndex(week[0], anchor, n) === frameIndex(addDaysKey(week[0], -1), anchor, n) ? ' open-start' : '')
                + (r.start + r.length === week.length && frameIndex(today, anchor, n) === frameIndex(addDaysKey(today, 1), anchor, n) ? ' open-end' : '')
                + (frames.has(r.index) ? ' is-done' : ''),
              style: `grid-column: ${r.start + 1} / span ${r.length}`,
              'aria-hidden': 'true',
            }))
            : [];

          return h('li', { class: 'habit' + (done ? ' done' : '') + (n > 1 ? ' is-interval' : ''), dataset: { id: hb.id } },
            h('label', { class: 'habit-label grow', title: coveredElsewhere ? `Done ${curFrame.map(shortDay).join(', ')} for this ${n}-day stretch` : null },
              h('input', { type: 'checkbox', class: 'habit-check' + (lastToggle === hb.id + '|' + today ? ' pop' : ''), checked: done, disabled: coveredElsewhere, onchange: () => toggle(hb, today) }),
              h('span', { class: 'habit-name' }, hb.name,
                n > 1 ? h('span', { class: 'habit-every' }, intervalLabel(n).replace('Every ', 'every ')) : null)),
            h('span', { class: 'streak' + (s ? ' is-hot' : ''), title: streakTitle }, s ? icon('flame') : null, s ? String(s) : '–'),
            h('span', { class: 'dots' + (n > 1 ? ' is-framed' : '') }, ...frameEls, ...week.map(dotFor)),
            h('div', { class: 'row-actions' }, iconButton('pencil', 'Edit ' + hb.name, () => { editing = hb.id; draw(); }, 'small')));
        })));
    }
    draw();
    lastToggle = null;
  },
};
