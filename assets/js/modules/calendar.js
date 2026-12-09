import { h, emptyState, iconButton, icon } from '../dom.js';

// Set by the ↻ button; consumed by the next render to bypass the server cache.
let forceRefresh = false;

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

export default {
  id: 'calendar',
  title: 'Calendar',
  async render(el, ctx) {
    const force = forceRefresh;
    forceRefresh = false;
    const refreshBtn = iconButton('refresh', 'Refresh calendar', () => {
      refreshBtn.classList.add('is-spinning');
      forceRefresh = true;
      ctx.refresh();
    }, 'calendar-refresh');
    ctx.setTools(refreshBtn);

    const r = await ctx.api('api/calendar.php' + (force ? '?refresh=1' : ''));
    if (!r.ok && r.error === 'not_configured') {
      el.dataset.calendar = 'not-configured';
      el.append(emptyState('Connect Google Calendar to see the next 3 days.', 'clock',
        h('ol', { class: 'small cal-setup' },
          h('li', {}, 'In Google Calendar: Settings → your calendar → Integrate calendar → copy “Secret address in iCal format”'),
          h('li', {}, 'Add it to ', h('code', {}, '.env'), ' as ', h('code', {}, 'GOOGLE_CALENDAR_ICS_URL'), ', then refresh'))));
      return;
    }
    if (!r.ok) throw new Error(r.error || 'calendar unavailable');

    el.dataset.calendar = 'ready';
    const tz = r.timezone || undefined;
    for (const day of r.days) {
      el.append(h('section', { class: 'cal-day', dataset: { date: day.date } },
        dayHeading(day),
        day.events.length
          ? h('ul', { class: 'list cal-events' }, day.events.map((ev) => eventRow(ev, tz)))
          : h('p', { class: 'cal-empty' }, 'No events')));
    }
    if (r.stale) {
      el.append(h('p', { class: 'notice' }, icon('info'), h('span', {}, 'Couldn\'t refresh, so this is the last saved calendar.')));
    }
  },
};
