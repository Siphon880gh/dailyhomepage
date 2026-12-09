import { h, emptyState, button, iconButton, settingsToggle, field, icon } from '../dom.js';
import { isAllowedCalendarUrl } from '../lib/calendarUrl.js';

const SETTING = 'calendar.icsUrl';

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

export default {
  id: 'calendar',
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

    let r;
    try {
      r = await ctx.api('api/calendar.php', { body: { url: savedUrl || undefined, refresh: force || undefined } });
    } catch (e) {
      r = { ok: false, error: e.message };
    }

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
