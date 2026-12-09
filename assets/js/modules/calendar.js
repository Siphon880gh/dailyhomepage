import { h, emptyState, button, iconButton, settingsToggle, field, icon, segmented } from '../dom.js';
import { isAllowedCalendarUrl } from '../lib/calendarUrl.js';

const SETTING = 'calendar.icsUrl';
const VIEW_SETTING = 'calendar.expandedView'; // 'days' (3-day grid) | 'weeks' (2 weeks) | 'month'
const EXPANDED_VIEWS = ['days', 'weeks', 'month'];

// Set by the ↻ button; consumed by the next render to bypass the server cache.
let forceRefresh = false;
// Keeps the settings panel open across the re-render after Save.
let settingsOpen = false;

const timeFmt = (tz) => new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', timeZone: tz });

function dayHeading(day) {
  const d = new Date(day.date + 'T12:00:00');
  const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return h('h3', { class: 'cal-day-head' }, h('span', {}, day.label), h('span', { class: 'cal-day-date' }, `${day.weekday}, ${date}`));
}

function eventRow(ev, tz) {
  const fmt = timeFmt(tz);
  const time = ev.allDay ? 'All day'
    : ev.start === ev.end ? fmt.format(new Date(ev.start))
      : `${fmt.format(new Date(ev.start))} – ${fmt.format(new Date(ev.end))}`;
  return h('li', { class: 'cal-event' + (ev.allDay ? ' is-allday' : '') },
    h('span', { class: 'cal-time' }, time),
    h('span', { class: 'cal-title' }, h('span', {}, ev.title), ev.location ? h('span', { class: 'cal-location' }, ev.location) : null));
}

const instructions = () => h('ol', { class: 'small cal-setup' },
  h('li', {}, 'In Google Calendar: Settings → your calendar → Integrate calendar → copy “Secret address in iCal format”'),
  h('li', {}, 'Paste it here and Save. It is stored in this browser only.'));

// URL form used both for first-time setup and in the gear panel.
function urlForm(ctx, savedUrl, { setup = false } = {}) {
  const input = h('input', { type: 'url', name: 'calendar-url', class: 'grow', placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics', value: savedUrl, autocomplete: 'off', spellcheck: 'false' });
  const msg = h('p', { class: 'small cal-form-msg', hidden: true });
  const save = async (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) {
      msg.hidden = false;
      msg.textContent = 'Paste your iCal address first.';
      return;
    }
    if (!isAllowedCalendarUrl(value)) {
      msg.hidden = false;
      msg.textContent = 'Use an https Google Calendar iCal address (calendar.google.com) or an https .ics address.';
      return;
    }
    await ctx.db.setSetting(SETTING, value);
    settingsOpen = !setup;
    forceRefresh = true;
    ctx.reload();
  };
  const clear = async () => {
    await ctx.db.setSetting(SETTING, '');
    settingsOpen = false;
    ctx.reload();
  };
  return h('form', { class: 'form calendar-url-form' + (setup ? ' cal-setup-form' : ' settings-panel'), hidden: !setup && !settingsOpen, onsubmit: save },
    field('Google Calendar iCal address', input),
    instructions(),
    msg,
    h('div', { class: 'form-actions' },
      h('button', { type: 'submit', class: 'btn small primary calendar-save' }, 'Save'),
      savedUrl ? button('Clear', clear, 'btn small calendar-clear') : null));
}

function errorText(code) {
  if (code === 'invalid_url') return 'That calendar address isn\'t allowed. Use an https Google Calendar iCal address or an https .ics address.';
  return `Couldn't load the calendar: ${code}`;
}

// Minutes since local midnight of `day` (YYYY-MM-DD) for an ISO timestamp, in tz.
function minutesInDay(iso, day, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(iso)).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const mins = Number(parts.hour) * 60 + Number(parts.minute);
  if (date < day) return 0;
  if (date > day) return 24 * 60;
  return mins;
}

function hourText(hour) {
  return hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`;
}

function calendarGrid(days, tz, { headings = true } = {}) {
  const HOUR_PX = 44;
  // Visible hour range: default 7 AM–9 PM, widened to include every timed event.
  let from = 7, to = 21;
  for (const day of days) {
    for (const ev of day.events) {
      if (ev.allDay) continue;
      from = Math.min(from, Math.floor(minutesInDay(ev.start, day.date, tz) / 60));
      to = Math.max(to, Math.ceil(minutesInDay(ev.end, day.date, tz) / 60));
    }
  }
  from = Math.max(0, from);
  to = Math.min(24, Math.max(to, from + 1));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const bodyHeight = hours.length * HOUR_PX;

  const gutter = h('div', { class: 'cal-grid-gutter', style: `height:${bodyHeight}px` },
    hours.map((hr, i) => h('span', { class: 'cal-grid-hour', style: `top:${i * HOUR_PX}px` }, hourText(hr))));

  const columns = days.map((day) => {
    const allDay = day.events.filter((e) => e.allDay);
    const timed = day.events.filter((e) => !e.allDay);
    const fmt = timeFmt(tz);
    const blocks = timed.map((ev) => {
      const startMin = minutesInDay(ev.start, day.date, tz);
      const endMin = Math.max(minutesInDay(ev.end, day.date, tz), startMin + 30);
      const top = ((startMin - from * 60) / 60) * HOUR_PX;
      const height = Math.max(38, ((endMin - startMin) / 60) * HOUR_PX - 2);
      const time = ev.start === ev.end ? fmt.format(new Date(ev.start)) : `${fmt.format(new Date(ev.start))} – ${fmt.format(new Date(ev.end))}`;
      return h('div', { class: 'cal-block', style: `top:${Math.max(0, top)}px;height:${height}px` },
        h('span', { class: 'cal-block-time' }, time),
        h('span', { class: 'cal-block-title' }, ev.title),
        ev.location ? h('span', { class: 'cal-block-location' }, ev.location) : null);
    });
    return h('section', { class: 'cal-grid-col', dataset: { date: day.date } },
      h('div', { class: 'cal-grid-allday' },
        allDay.length ? allDay.map((ev) => h('span', { class: 'cal-allday-chip' }, ev.title, ev.location ? h('span', { class: 'cal-block-location' }, ' · ' + ev.location) : null))
          : h('span', { class: 'cal-empty' }, 'No all-day events')),
      h('div', { class: 'cal-grid-body', style: `height:${bodyHeight}px` },
        hours.map((_, i) => h('span', { class: 'cal-grid-line', style: `top:${i * HOUR_PX}px` })),
        blocks));
  });

  return h('div', { class: 'cal-grid', style: `--cal-cols:${days.length}` },
    headings ? h('div', { class: 'cal-grid-head' }, h('span', {}), days.map((day) => dayHeading(day))) : null,
    h('div', { class: 'cal-grid-allday-row' }, h('span', { class: 'cal-grid-gutter-label' }, 'All day'),
      columns.map((c) => c.querySelector('.cal-grid-allday'))),
    h('div', { class: 'cal-grid-main' }, gutter, columns.map((c) => c.querySelector('.cal-grid-body'))));
}


// ---- Expanded month view -------------------------------------------------
// Expanded-view state (module scope, so it survives quiet re-renders).
let expandedView = null; // loaded from settings on first expanded render
let monthAnchor = null; // 'YYYY-MM-01' of the displayed month
let weeksStart = null; // 'YYYY-MM-DD' Sunday starting the displayed 2 weeks
let selectedDay = null; // 'YYYY-MM-DD' shown in the day panel, or null
const rangeCache = new Map(); // 'start..end' -> response

const pad2 = (n) => String(n).padStart(2, '0');
function ymdAdd(date, days) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function monthAdd(month, n) {
  const d = new Date(month + 'T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 8) + '01';
}
function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
// The 6-week (42-day) grid for a month, starting on the Sunday on or before the 1st.
function monthGridRange(month) {
  const dow = new Date(month + 'T12:00:00Z').getUTCDay();
  const start = ymdAdd(month, -dow);
  return { start, end: ymdAdd(start, 41) };
}
function sundayOf(date) {
  return ymdAdd(date, -new Date(date + 'T12:00:00Z').getUTCDay());
}
function twoWeekRange(start) {
  return { start, end: ymdAdd(start, 13) };
}
// "Dec 6 – Dec 19, 2026" (adds the start year when the range crosses a year).
function rangeTitle(start, end) {
  const s = new Date(start + 'T12:00:00');
  const e = new Date(end + 'T12:00:00');
  const md = { month: 'short', day: 'numeric' };
  const sameYear = s.getFullYear() === e.getFullYear();
  const left = s.toLocaleDateString(undefined, sameYear ? md : { ...md, year: 'numeric' });
  return `${left} – ${e.toLocaleDateString(undefined, { ...md, year: 'numeric' })}`;
}
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthName = (month) => new Date(month + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
function dayTitle(date) {
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function startTimeShort(iso, tz) {
  return new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(iso)).replace(':00', '').replace(' ', '').toLowerCase();
}

async function fetchRange(ctx, savedUrl, start, end, force) {
  const key = `${savedUrl}|${start}..${end}`;
  if (!force && rangeCache.has(key)) return rangeCache.get(key);
  const r = await ctx.api('api/calendar.php', { body: { url: savedUrl || undefined, start, end, refresh: force || undefined } });
  if (r && r.ok) rangeCache.set(key, r);
  return r;
}

let escHandler = null;
function setEscHandler(fn) {
  if (escHandler) document.removeEventListener('keydown', escHandler);
  escHandler = fn;
  if (fn) document.addEventListener('keydown', escHandler);
}

function viewToggle(ctx) {
  const seg = segmented('Calendar view', [{ value: 'days', label: '3 days' }, { value: 'weeks', label: '2 weeks' }, { value: 'month', label: 'Month' }], expandedView, async (v) => {
    expandedView = v;
    await ctx.db.setSetting(VIEW_SETTING, v);
    ctx.refresh();
  });
  seg.classList.add('calendar-view-toggle');
  return seg;
}

// Shared by the Month (6 weeks) and 2 weeks views: week-row grid + optional day panel.
function monthView(ctx, r, view = 'month') {
  const tz = r.timezone || undefined;
  const today = todayLocal();
  const byDate = new Map(r.days.map((d) => [d.date, d]));
  const twoWeeks = view === 'weeks';
  const { start, end } = twoWeeks ? twoWeekRange(weeksStart) : monthGridRange(monthAnchor);
  const cellCount = twoWeeks ? 14 : 42;
  const maxEvents = twoWeeks ? 6 : 3;
  const monthKey = monthAnchor.slice(0, 7);
  const rerender = () => ctx.refresh();

  const nav = (label, iconName, fn, cls) => iconButton(iconName, label, fn, cls);
  const toolbar = h('div', { class: 'cal-month-toolbar' },
    h('h3', { class: 'cal-month-title' }, twoWeeks ? rangeTitle(start, end) : monthName(monthAnchor)),
    nav(twoWeeks ? 'Previous 2 weeks' : 'Previous month', 'chevronLeft', () => {
      if (twoWeeks) weeksStart = ymdAdd(weeksStart, -14); else monthAnchor = monthAdd(monthAnchor, -1);
      rerender();
    }, 'cal-month-prev'),
    nav(twoWeeks ? 'Next 2 weeks' : 'Next month', 'chevronRight', () => {
      if (twoWeeks) weeksStart = ymdAdd(weeksStart, 14); else monthAnchor = monthAdd(monthAnchor, 1);
      rerender();
    }, 'cal-month-next'),
    button('Today', () => {
      if (twoWeeks) weeksStart = sundayOf(today); else monthAnchor = today.slice(0, 8) + '01';
      rerender();
    }, 'btn small cal-month-today'));

  const cells = [];
  for (let i = 0; i < cellCount; i++) {
    const date = ymdAdd(start, i);
    const day = byDate.get(date) || { date, events: [] };
    const events = day.events;
    const shown = events.slice(0, maxEvents);
    const more = events.length - shown.length;
    const cls = ['cal-month-day'];
    if (!twoWeeks && date.slice(0, 7) !== monthKey) cls.push('is-outside');
    if (date === today) cls.push('is-today');
    if (date === selectedDay) cls.push('is-selected');
    cells.push(h('button', {
      type: 'button', class: cls.join(' '), dataset: { date }, 'aria-pressed': String(date === selectedDay),
      'aria-label': `${dayTitle(date)}, ${events.length} event${events.length === 1 ? '' : 's'}`,
      onclick: () => { selectedDay = date; rerender(); },
    },
      h('span', { class: 'cal-month-daynum' }, String(Number(date.slice(8, 10)))),
      h('span', { class: 'cal-month-events' },
        shown.map((ev) => h('span', { class: 'cal-month-event' + (ev.allDay ? ' is-allday' : '') },
          !ev.allDay && ev.start ? h('span', { class: 'cal-month-event-time' }, startTimeShort(ev.start, tz) + ' ') : null,
          ev.title)),
        more > 0 ? h('span', { class: 'cal-month-more' }, `+${more} more`) : null)));
  }

  const month = h('div', { class: 'cal-month' + (twoWeeks ? ' is-two-weeks' : '') }, toolbar,
    h('div', { class: 'cal-month-weekdays' }, weekdayNames.map((w) => h('span', {}, w))),
    h('div', { class: 'cal-month-grid' }, cells));

  let panel = null;
  if (selectedDay) {
    const day = byDate.get(selectedDay) || { date: selectedDay, label: '', weekday: '', events: [] };
    const move = (n) => {
      selectedDay = ymdAdd(selectedDay, n);
      // Follow the selection outside the visible grid, and load that grid if needed.
      if (twoWeeks) {
        if (selectedDay < start || selectedDay > end) weeksStart = sundayOf(selectedDay);
      } else if (selectedDay.slice(0, 7) !== monthAnchor.slice(0, 7)) {
        monthAnchor = selectedDay.slice(0, 8) + '01';
      }
      rerender();
    };
    const close = () => { selectedDay = null; rerender(); };
    panel = h('aside', { class: 'cal-day-panel', dataset: { date: selectedDay }, 'aria-label': dayTitle(selectedDay) },
      h('div', { class: 'cal-day-panel-head' },
        h('h3', { class: 'cal-day-panel-title' }, dayTitle(selectedDay)),
        nav('Previous day', 'chevronLeft', () => move(-1), 'cal-day-prev'),
        nav('Next day', 'chevronRight', () => move(1), 'cal-day-next'),
        nav('Close day', 'x', close, 'cal-day-close')),
      calendarGrid([day], tz, { headings: false }));
    setEscHandler((e) => {
      if (e.key === 'Escape' && selectedDay) { selectedDay = null; rerender(); }
    });
  } else {
    setEscHandler(null);
  }

  return h('div', { class: 'cal-month-layout' + (panel ? ' has-panel' : '') }, month, panel);
}

export default {
  id: 'calendar',
  hasExpandedView: true, // distinct full-row layout; shows the expand toggle outside Customize
  title: 'Calendar',
  async render(el, ctx) {
    const force = forceRefresh;
    forceRefresh = false;
    const savedUrl = (await ctx.db.getSetting(SETTING, '')) || '';

    const refreshBtn = iconButton('refresh', 'Refresh calendar', () => {
      refreshBtn.classList.add('is-spinning');
      forceRefresh = true;
      ctx.refresh();
    }, 'calendar-refresh');
    const settings = urlForm(ctx, savedUrl);
    const gear = settingsToggle(settings, 'Calendar address');
    gear.classList.add('calendar-gear');
    ctx.setTools(refreshBtn, gear);

    if (ctx.expanded && expandedView === null) {
      const saved = await ctx.db.getSetting(VIEW_SETTING, 'days');
      expandedView = EXPANDED_VIEWS.includes(saved) ? saved : 'days';
    }
    const monthMode = ctx.expanded && (expandedView === 'month' || expandedView === 'weeks');
    if (monthMode && !monthAnchor) monthAnchor = todayLocal().slice(0, 8) + '01';
    if (monthMode && !weeksStart) weeksStart = sundayOf(todayLocal());
    const gridRange = !monthMode ? null : expandedView === 'weeks' ? twoWeekRange(weeksStart) : monthGridRange(monthAnchor);

    let r;
    try {
      r = monthMode
        ? await fetchRange(ctx, savedUrl, gridRange.start, gridRange.end, force)
        : await ctx.api('api/calendar.php', { body: { url: savedUrl || undefined, refresh: force || undefined } });
    } catch (e) {
      r = { ok: false, error: e.message };
    }
    if (!monthMode) setEscHandler(null);

    if (!r.ok && r.error === 'not_configured') {
      el.dataset.calendar = 'not-configured';
      gear.hidden = true; // the setup form is already on the card
      el.append(h('p', { class: 'cal-intro' }, 'Connect Google Calendar to see the next 3 days.'), urlForm(ctx, '', { setup: true }));
      return;
    }
    el.append(settings);
    if (!r.ok) {
      el.dataset.calendar = 'error';
      el.append(h('div', { class: 'state-error calendar-error' }, icon('alert'), h('p', {}, errorText(r.error || 'calendar unavailable')),
        h('div', { class: 'row' }, button('Retry', () => { forceRefresh = true; ctx.reload(); }, 'btn small'),
          button('Change address', () => { settings.hidden = false; settings.querySelector('input').focus(); }, 'btn small'))));
      return;
    }

    el.dataset.calendar = 'ready';
    const tz = r.timezone || undefined;
    if (ctx.expanded) {
      ctx.setTools(viewToggle(ctx), refreshBtn, gear);
      if (monthMode) {
        // Expanded Month (6-week grid) or 2 weeks view, optional day panel with that day's hour grid.
        el.dataset.view = expandedView;
        el.append(monthView(ctx, r, expandedView));
      } else {
        // Expanded (full-row) grid: one column per day; all-day events in a top band,
        // then an hour-row grid with timed events placed by start time.
        el.dataset.view = 'grid';
        el.append(calendarGrid(r.days, tz));
      }
    } else {
      el.dataset.view = 'list';
      for (const day of r.days) {
        el.append(h('section', { class: 'cal-day', dataset: { date: day.date } },
          dayHeading(day),
          day.events.length
            ? h('ul', { class: 'list cal-events' }, day.events.map((ev) => eventRow(ev, tz)))
            : h('p', { class: 'cal-empty' }, 'No events')));
      }
    }
    if (r.stale) {
      el.append(h('p', { class: 'notice' }, icon('info'), h('span', {}, 'Couldn\'t refresh, so this is the last saved calendar.')));
    }
  },
};
