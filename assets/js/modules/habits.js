import { h, emptyState, button, iconButton, icon, panelToggle } from '../dom.js';
import { uid, dateKey, addDays as addDaysKey } from '../lib/util.js';
import {
  weekStart, weekDays, weekFrames, datesByHabit, logId, INTERVAL_OPTIONS, habitInterval, intervalLabel, frameIndex, doneFrames, frameStreak,
} from '../lib/habits.js';

const dayLabel = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

const shortDay = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });

// The control the user just toggled gets a one-off "pop" after the re-render.
let lastToggle = null;
// Browsing survives check-ins, but a fresh page always opens the current week.
let selectedWeek = null;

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
    const currentWeek = weekStart(today);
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
      const week = weekDays(selectedWeek && selectedWeek < currentWeek ? selectedWeek : currentWeek);
      const isCurrentWeek = week[0] === currentWeek;
      const showWeek = (key, focusSelector) => {
        selectedWeek = key < currentWeek ? key : null;
        editing = null;
        draw();
        el.querySelector(focusSelector)?.focus({ preventScroll: true });
      };
      const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      const weekLabel = dateFormat.formatRange(new Date(week[0] + 'T12:00:00'), new Date(week[6] + 'T12:00:00'));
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
        h('nav', { class: 'habit-week-nav', 'aria-label': 'Habit weeks' },
          iconButton('chevronLeft', 'Previous week', () => showWeek(addDaysKey(week[0], -7), '.habit-week-prev'), 'small habit-week-prev'),
          h('div', { class: 'habit-week-label', 'aria-live': 'polite', 'aria-atomic': 'true' },
            h('strong', { class: 'habit-week-range' }, weekLabel),
            isCurrentWeek ? h('span', { class: 'meta' }, 'This week')
              : button('Back to this week', () => showWeek(currentWeek, '.habit-week-prev'), 'btn small link habit-week-today')),
          iconButton('chevronRight', 'Next week', () => showWeek(addDaysKey(week[0], 7), '.habit-week-prev'), 'small habit-week-next', { disabled: isCurrentWeek })),
        h('div', { class: 'habit-legend', 'aria-label': 'Habit interval colors' },
          h('span', { class: 'is-done' }, icon('check'), 'Done'),
          h('span', { class: 'is-due' }, icon('clock'), 'Due'),
          h('span', { class: 'is-overdue' }, icon('alert'), 'Missed')),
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

          const runs = weekFrames(week, dates, anchor, n, today);
          const missed = runs.filter((r) => r.status === 'overdue').length;
          const due = runs.find((r) => r.status === 'due');
          const statusText = missed ? `${missed} missed ${n === 1 ? (missed === 1 ? 'day' : 'days') : (missed === 1 ? 'interval' : 'intervals')}`
            : due ? (due.lastDate === today ? 'Due today' : 'Due ' + shortDay(due.lastDate) + ', ' + new Date(due.lastDate + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : '';
          const dotFor = (k, col) => {
            const on = dates.has(k);
            const run = runs.find((r) => col >= r.start && col < r.start + r.length);
            const fr = n > 1 ? frames.get(run.index) : null;
            const covered = !on && !!fr;
            const future = k > today;
            const inactive = run.status === 'inactive';
            const state = inactive ? 'Before this habit started' : on ? 'Completed'
              : covered ? `Covered by ${fr.map(shortDay).join(', ')}`
                : future ? 'Future date' : run.status === 'overdue' ? 'Missed interval' : 'Not done yet';
            const label = `${hb.name}, ${dayLabel(k)}: ${state}`;
            return h('button', {
              type: 'button',
              class: 'dot is-' + run.status + (on ? ' on' : '') + (covered ? ' is-covered' : '') + (future ? ' is-future' : '') + (k === today ? ' today' : '') + (lastToggle === hb.id + '|' + k ? ' pop' : ''),
              style: `grid-column: ${col + 1}`,
              title: label, dataset: { date: k },
              'aria-label': label, 'aria-pressed': String(on), 'aria-current': k === today ? 'date' : null,
              disabled: covered || future || inactive,
              onclick: () => toggle(hb, k),
            }, h('span', { class: 'dot-weekday', 'aria-hidden': 'true' }, shortDay(k)),
            h('span', { class: 'dot-bubble', 'aria-hidden': 'true' }, String(Number(k.slice(-2))),
              on ? h('span', { class: 'dot-mark' }, icon('check'))
                : run.status === 'overdue' ? h('span', { class: 'dot-mark' }, '!') : null));
          };
          const frameEls = n > 1 ? runs.map((r) => h('span', {
            class: 'dot-frame is-' + r.status + (r.openStart ? ' open-start' : '') + (r.openEnd ? ' open-end' : ''),
            style: `grid-column: ${r.start + 1} / span ${r.length}`,
            'aria-hidden': 'true',
          })) : [];

          return h('li', { class: 'habit' + (isCurrentWeek && done ? ' done' : '') + (n > 1 ? ' is-interval' : ''), dataset: { id: hb.id } },
            h('div', { class: 'habit-head' },
              h(isCurrentWeek ? 'label' : 'div', { class: 'habit-label grow', title: isCurrentWeek && coveredElsewhere ? `Done ${curFrame.map(shortDay).join(', ')} for this ${n}-day stretch` : null },
                isCurrentWeek ? h('input', { type: 'checkbox', class: 'habit-check' + (lastToggle === hb.id + '|' + today ? ' pop' : ''), 'aria-label': hb.name + ': done today', checked: done, disabled: coveredElsewhere, onchange: () => toggle(hb, today) }) : null,
                h('span', { class: 'habit-name' }, hb.name)),
              h('span', { class: 'streak' + (s ? ' is-hot' : ''), title: streakTitle, 'aria-label': streakTitle }, s ? icon('flame') : null, s ? String(s) : '–'),
              h('div', { class: 'row-actions' }, iconButton('pencil', 'Edit ' + hb.name, () => { editing = hb.id; draw(); }, 'small'))),
            h('div', { class: 'habit-detail' }, h('span', { class: 'habit-every' }, intervalLabel(n)),
              statusText ? h('span', { class: 'habit-status is-' + (missed ? 'overdue' : 'due') }, statusText) : null),
            h('div', { class: 'dots' + (n > 1 ? ' is-framed' : ''), role: 'group', 'aria-label': hb.name + ', ' + weekLabel }, ...frameEls, ...week.map(dotFor)));

        })));
    }
    draw();
    lastToggle = null;
  },
};
