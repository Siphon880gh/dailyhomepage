import { h, emptyState, button, iconButton, settingsToggle, field, icon, segmented } from '../dom.js';
import { isAllowedCalendarUrl } from '../lib/calendarUrl.js';
import { PALETTE, MAX_CALENDARS, loadCalendars, saveCalendars, newId, nextColor, maskUrl } from '../lib/calendars.js';
import { SPAN_DAYS, normalizeSpan, ymdAdd, sundayOf, resolvedWindow, dateOutside, prevPageBlocked, nextPageBlocked } from '../lib/calendarWindow.js';

const VIEW_SETTING = 'calendar.expandedView'; // 'days' (3-day grid) | 'weeks' (2 weeks) | 'month'
const SPAN_SETTING = 'calendar.spanDays'; // 56 | 180 | 365 — how far Refresh loads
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

function eventRow(ev, tz, colorOf = () => null) {
  const fmt = timeFmt(tz);
  const time = ev.allDay ? 'All day'
    : ev.start === ev.end ? fmt.format(new Date(ev.start))
      : `${fmt.format(new Date(ev.start))} – ${fmt.format(new Date(ev.end))}`;
  return h('li', { class: 'cal-event' + (ev.allDay ? ' is-allday' : ''), style: colorStyle(colorOf, ev), dataset: { calendar: ev.calendarId || null } },
    h('span', { class: 'cal-time' }, time),
    h('span', { class: 'cal-title' }, h('span', {}, ev.title), ev.location ? h('span', { class: 'cal-location' }, ev.location) : null));
}

function googleUrl() {
  const ns = new URLSearchParams(location.search).get('ns');
  return 'api/google-calendar.php' + (ns ? '?ns=' + encodeURIComponent(ns) : '');
}

let googleNotice = '';
let editGoogleClient = false;
let openGoogleMethod = false;
let openIcsMethod = false;

function methodCard({ id, title, description, open, body }) {
  const details = h('details', { class: 'cal-method', dataset: { method: id }, open: open || null },
    h('summary', {},
      h('span', { class: 'cal-method-copy' },
        h('span', { class: 'cal-method-title' }, title),
        h('span', { class: 'cal-method-desc' }, description)),
      icon('chevronDown', 'cal-method-chevron')),
    h('div', { class: 'cal-method-body' }, body));
  details.addEventListener('toggle', () => {
    if (id === 'google') openGoogleMethod = details.open;
    if (id === 'ics') openIcsMethod = details.open;
  });
  return details;
}
function takeGcalParam() {
  try {
    const params = new URLSearchParams(location.search);
    const gcal = params.get('gcal');
    if (!gcal) return;
    params.delete('gcal');
    history.replaceState({}, '', location.pathname + (params.toString() ? '?' + params.toString() : '') + location.hash);
    settingsOpen = true;
    googleNotice = gcal === '1'
      ? 'Google Calendar connected. Add the calendars you want to see.'
      : gcal === 'denied'
        ? 'Google Calendar sign-in was cancelled.'
        : 'Could not connect Google Calendar. Try Connect again.';
  } catch (e) { /* keep the current page */ }
}

// Controls inside the Google account card. The card itself stays collapsed until opened.
function googleMethodBody(ctx, google) {
  const url = googleUrl();
  const notice = googleNotice
    ? h('p', { class: 'notice cal-google-notice' }, googleNotice)
    : null;
  if (googleNotice || editGoogleClient) openGoogleMethod = true;
  googleNotice = '';
  const fail = (err) => h('p', { class: 'small cal-google-error', role: 'alert' }, err);
  if (!google) return h('p', { class: 'small' }, 'Calendar account is unavailable.');

  if (!google.configured || editGoogleClient) {
    const idInput = h('input', { type: 'text', name: 'clientId', autocomplete: 'off', spellcheck: 'false', placeholder: '….apps.googleusercontent.com', value: google.clientId || '' });
    const secretInput = h('input', { type: 'password', name: 'clientSecret', autocomplete: 'off', spellcheck: 'false', placeholder: google.hasSecret ? 'Saved · leave blank to keep it' : 'GOCSPX-…' });
    const msg = h('p', { class: 'small cal-google-error', role: 'alert', hidden: true });
    const redirect = google.redirectUri || '';
    return h('div', { class: 'cal-google' },
      notice,
      h('p', { class: 'small' }, 'In the same Google Cloud OAuth client as appointments, add this under Authorized redirect URIs:'),
      h('p', { class: 'cal-google-redirect' },
        h('code', {}, redirect),
        h('button', { type: 'button', class: 'btn small', onclick: async () => {
          try { await navigator.clipboard.writeText(redirect); googleNotice = 'Redirect URL copied.'; ctx.refresh(); }
          catch (e) { googleNotice = 'Copy the redirect URL from the box.'; ctx.refresh(); }
        } }, 'Copy')),
      h('form', { class: 'form cal-google-setup', onsubmit: async (e) => {
        e.preventDefault();
        msg.hidden = true;
        try {
          await ctx.api(url, { body: { clientId: idInput.value, clientSecret: secretInput.value } });
          settingsOpen = true;
          editGoogleClient = false;
          googleNotice = 'Google Cloud client saved. Connect Google Calendar next.';
          ctx.reload();
        } catch (err) {
          msg.hidden = false;
          msg.textContent = err.message || 'Could not save the client.';
        }
      } },
        field('Client ID', idInput),
        field('Client secret', secretInput),
        msg,
        h('div', { class: 'form-actions' },
          h('button', { type: 'submit', class: 'btn small primary' }, 'Save'),
          editGoogleClient ? h('button', { type: 'button', class: 'btn small', onclick: () => { editGoogleClient = false; ctx.refresh(); } }, 'Cancel') : null)));
  }

  if (!google.connected) {
    const base = googleUrl();
    const connect = base + (base.includes('?') ? '&' : '?') + 'action=connect';
    return h('div', { class: 'cal-google' },
      notice,
      google.error ? fail(google.error) : null,
      h('div', { class: 'form-actions' },
        h('a', { class: 'btn small primary', href: connect }, 'Connect Google Calendar'),
        h('button', { type: 'button', class: 'btn small', onclick: () => { editGoogleClient = true; settingsOpen = true; ctx.refresh(); } }, 'Change Client ID')));
  }

  const selected = new Set((google.selected || []).map((c) => c.id));
  const available = (google.calendars || []).filter((c) => c.id && !selected.has(c.id));
  const remove = (cal) => h('li', { class: 'cal-google-row', dataset: { id: cal.id } },
    h('span', { class: 'cal-color-dot', style: `--swatch:${cal.color || '#039be5'}` }),
    h('span', { class: 'cal-google-name' }, cal.name, cal.primary ? h('span', { class: 'small cal-google-primary' }, ' (primary)') : null),
    h('button', {
      type: 'button', class: 'btn small cal-google-remove',
      onclick: async (e) => {
        e.currentTarget.disabled = true;
        try {
          await ctx.api(url, { body: { remove: cal.id } });
          settingsOpen = true;
          forceRefresh = true;
          ctx.reload();
        } catch (err) {
          e.currentTarget.disabled = false;
          googleNotice = err.message || 'Could not update calendars.';
          ctx.refresh();
        }
      },
    }, 'Remove'));
  const pick = h('select', { name: 'calendarId', class: 'cal-google-pick', required: true },
    available.map((c) => h('option', { value: c.id }, c.name + (c.primary ? ' (primary)' : ''))));
  const addForm = available.length
    ? h('form', { class: 'cal-google-pick-form', onsubmit: async (e) => {
      e.preventDefault();
      const submit = e.target.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await ctx.api(url, { body: { add: pick.value } });
        settingsOpen = true;
        forceRefresh = true;
        ctx.reload();
      } catch (err) {
        submit.disabled = false;
        googleNotice = err.message || 'Could not add that calendar.';
        ctx.refresh();
      }
    } },
      field('Add a calendar from this account', pick),
      h('button', { type: 'submit', class: 'btn small primary cal-google-add' }, 'Add calendar'))
    : h('p', { class: 'small' }, (google.calendars || []).length ? 'Every calendar on this account is already shown.' : 'No calendars on this Google account.');

  return h('div', { class: 'cal-google' },
    notice,
    google.error ? fail(google.error) : null,
    h('p', { class: 'cal-google-who' }, google.email ? `Connected as ${google.email}` : 'Connected'),
    h('div', { class: 'form-actions' },
      h('button', { type: 'button', class: 'btn small', onclick: async () => {
        await ctx.api(url, { body: { disconnect: true } });
        settingsOpen = true;
        googleNotice = 'Google Calendar disconnected.';
        forceRefresh = true;
        ctx.reload();
      } }, 'Disconnect'),
      h('button', { type: 'button', class: 'btn small', onclick: () => { editGoogleClient = true; settingsOpen = true; ctx.refresh(); } }, 'Change Client ID')),
    h('h3', { class: 'cal-manage-subtitle' }, 'Shown'),
    (google.selected || []).length
      ? h('ul', { class: 'cal-google-list' }, google.selected.map(remove))
      : h('p', { class: 'small' }, 'None added yet.'),
    addForm);
}

const instructions = () => h('ol', { class: 'small cal-setup' },
  h('li', {}, 'In Google Calendar: Settings → your calendar → Integrate calendar → copy “Secret address in iCal format”'),
  h('li', {}, 'Paste it here and Save. It is stored in this browser only.'));

// Gear panel / setup: manage several calendars (name, color, enabled, delete) and add new ones.
function calendarsPanel(ctx, calendars, { setup = false, google = null } = {}) {
  let confirmingId = null;
  const listEl = h('div', { class: 'cal-manage-list' });
  const persist = async (next) => {
    calendars = next;
    await saveCalendars(ctx.db, next);
    settingsOpen = !setup; // keep the gear panel open after a change
    forceRefresh = true;
    rangeCache.clear();
    ctx.reload();
  };

  function row(cal) {
    const swatches = h('div', { class: 'cal-swatches', role: 'radiogroup', 'aria-label': `Color for ${cal.name}` },
      PALETTE.map((p) => h('button', {
        type: 'button', role: 'radio', class: 'cal-swatch' + (p.value === cal.color ? ' is-selected' : ''),
        style: `--swatch:${p.value}`, 'aria-label': p.id, 'aria-checked': String(p.value === cal.color), title: p.id,
        onclick: () => persist(calendars.map((c) => (c.id === cal.id ? { ...c, color: p.value } : c))),
      })));
    const name = h('input', {
      type: 'text', class: 'cal-manage-name', value: cal.name, maxlength: '60', 'aria-label': 'Calendar name',
      onchange: (e) => {
        const v = e.target.value.trim();
        if (v && v !== cal.name) persist(calendars.map((c) => (c.id === cal.id ? { ...c, name: v } : c)));
        else e.target.value = cal.name;
      },
    });
    const toggle = h('button', {
      type: 'button', role: 'switch', class: 'cal-switch' + (cal.enabled ? ' is-on' : ''), 'aria-checked': String(cal.enabled),
      'aria-label': `${cal.enabled ? 'Hide' : 'Show'} ${cal.name}`, title: cal.enabled ? 'Shown' : 'Hidden',
      onclick: () => persist(calendars.map((c) => (c.id === cal.id ? { ...c, enabled: !c.enabled } : c))),
    }, h('span', { class: 'cal-switch-knob' }));
    const del = iconButton('trash', `Delete ${cal.name}`, () => { confirmingId = cal.id; renderList(); }, 'cal-manage-delete');

    const main = h('div', { class: 'cal-manage-row' + (cal.enabled ? '' : ' is-disabled'), dataset: { id: cal.id } },
      h('span', { class: 'cal-color-dot', style: `--swatch:${cal.color}` }),
      h('div', { class: 'cal-manage-fields' }, name, h('span', { class: 'cal-manage-url small', title: 'iCal address (hidden)' }, maskUrl(cal.url))),
      toggle, del);

    if (confirmingId !== cal.id) return h('div', { class: 'cal-manage-item' }, main, swatches);
    const confirm = h('div', { class: 'cal-manage-confirm', dataset: { id: cal.id } },
      h('p', { class: 'cal-manage-question' }, `Delete “${cal.name}”?`),
      h('div', { class: 'pin-pop-actions' },
        h('button', { type: 'button', class: 'btn small danger cal-delete-confirm', onclick: () => { confirmingId = null; persist(calendars.filter((c) => c.id !== cal.id)); } }, 'Confirm'),
        h('button', { type: 'button', class: 'btn small cal-delete-cancel', onclick: () => { confirmingId = null; renderList(); } }, 'Cancel')));
    return h('div', { class: 'cal-manage-item' }, main, confirm);
  }

  function renderList() {
    listEl.replaceChildren(...(calendars.length
      ? calendars.map(row)
      : [h('p', { class: 'small cal-manage-empty' }, 'No calendars yet.')]));
  }
  renderList();

  // Add calendar form
  const nameInput = h('input', { type: 'text', name: 'calendar-name', placeholder: 'e.g. Work', maxlength: '60' });
  const urlInput = h('input', { type: 'url', name: 'calendar-url', class: 'grow', placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics', autocomplete: 'off', spellcheck: 'false' });
  const msg = h('p', { class: 'small cal-form-msg', hidden: true });
  const full = calendars.length >= MAX_CALENDARS;
  const add = async (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (!url) {
      msg.hidden = false;
      msg.textContent = 'Paste your iCal address first.';
      return;
    }
    if (!isAllowedCalendarUrl(url)) {
      msg.hidden = false;
      msg.textContent = 'Use an https Google Calendar iCal address (calendar.google.com) or an https .ics address.';
      return;
    }
    if (calendars.some((c) => c.url === url)) {
      msg.hidden = false;
      msg.textContent = 'That calendar is already added.';
      return;
    }
    const name = nameInput.value.trim() || `Calendar ${calendars.length + 1}`;
    settingsOpen = !setup;
    await persist([...calendars, { id: newId(), name, url, color: nextColor(calendars), enabled: true }]);
  };
  const addForm = h('form', { class: 'cal-add-form', onsubmit: add },
    field('Name', nameInput),
    field('Google Calendar iCal address', urlInput),
    instructions(),
    msg,
    full ? h('p', { class: 'small' }, `You can add up to ${MAX_CALENDARS} calendars.`) : null,
    h('div', { class: 'form-actions' },
      h('button', { type: 'submit', class: 'btn small primary calendar-save', disabled: full }, 'Add calendar')));
  if (full) addForm.querySelector('button[type="submit"]').disabled = true;

  const googleBody = googleMethodBody(ctx, google);
  return h('div', { class: 'calendar-manage' + (setup ? ' cal-setup-form' : ' settings-panel'), hidden: !setup && !settingsOpen },
    calendars.length ? listEl : null,
    h('div', { class: 'cal-methods' },
      methodCard({
        id: 'google',
        title: 'Connect Google Calendar',
        description: 'Sign in once, then choose calendars from your account.',
        open: openGoogleMethod,
        body: googleBody,
      }),
      methodCard({
        id: 'ics',
        title: 'Add a calendar by ICS link',
        description: 'Copy each calendar’s secret iCal address and paste it here.',
        open: openIcsMethod,
        body: addForm,
      })));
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

function calendarGrid(days, tz, { headings = true, colorOf = () => null, range = null } = {}) {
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
  // A fixed range (a part of the day, or the full day) replaces the 7 AM–9 PM widening.
  if (range) [from, to] = range;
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
      let top = ((startMin - from * 60) / 60) * HOUR_PX;
      let height = Math.max(38, ((endMin - startMin) / 60) * HOUR_PX - 2);
      if (range) {
        // Clip events that start before or end after the visible range (e.g. span two parts of the day).
        if (endMin <= from * 60 || startMin >= to * 60) return null;
        const clipTop = Math.max(0, top);
        const clipBottom = Math.min(bodyHeight, top + height);
        top = clipTop;
        height = Math.max(14, clipBottom - clipTop);
      }
      const time = ev.start === ev.end ? fmt.format(new Date(ev.start)) : `${fmt.format(new Date(ev.start))} – ${fmt.format(new Date(ev.end))}`;
      return h('div', { class: 'cal-block', style: `top:${Math.max(0, top)}px;height:${height}px;${colorStyle(colorOf, ev) || ''}`, dataset: { calendar: ev.calendarId || null } },
        h('span', { class: 'cal-block-time' }, time),
        h('span', { class: 'cal-block-title' }, ev.title),
        ev.location ? h('span', { class: 'cal-block-location' }, ev.location) : null);
    });
    return h('section', { class: 'cal-grid-col', dataset: { date: day.date } },
      h('div', { class: 'cal-grid-allday' },
        allDay.length ? allDay.map((ev) => h('span', { class: 'cal-allday-chip', style: colorStyle(colorOf, ev), dataset: { calendar: ev.calendarId || null } }, ev.title, ev.location ? h('span', { class: 'cal-block-location' }, ' · ' + ev.location) : null))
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



// ---- Expanded 3-day grid: parts of the day --------------------------------
// Overnight 12–7 AM, Morning 7 AM–12 PM, Afternoon 12–6 PM, Evening 6 PM–12 AM. The expanded 3-day grid
// shows one part at a time (or all four stacked via "Show all").
const DAY_PARTS = [
  { id: 'overnight', label: 'Overnight', from: 0, to: 7 },
  { id: 'morning', label: 'Morning', from: 7, to: 12 },
  { id: 'afternoon', label: 'Afternoon', from: 12, to: 18 },
  { id: 'evening', label: 'Evening', from: 18, to: 24 },
];
const PART_SETTING = 'calendar.dayPart'; // { part: 'overnight' | 'morning' | 'afternoon' | 'evening' | 'all', date: 'YYYY-MM-DD' }
let dayPartChoice = null; // loaded from settings on first expanded 3-day render
let lastSinglePart = null; // part shown before "Show all", so "Show less" returns to it

function hourNow(tz) {
  return Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date())) % 24;
}
function partForHour(hour) {
  return DAY_PARTS.find((p) => hour >= p.from && hour < p.to) || DAY_PARTS[DAY_PARTS.length - 1];
}
// Timed events (from the enabled calendars the server returned) that overlap the part, across the visible days.
function partEventCount(days, part, tz) {
  let n = 0;
  for (const day of days) {
    for (const ev of day.events) {
      if (ev.allDay || !ev.start) continue;
      const start = minutesInDay(ev.start, day.date, tz);
      const end = Math.max(ev.end ? minutesInDay(ev.end, day.date, tz) : start, start + 1);
      if (start < part.to * 60 && end > part.from * 60) n++;
    }
  }
  return n;
}

function partsGrid(ctx, days, tz, colorOf) {
  const saved = dayPartChoice;
  let choice = saved && saved.date === todayLocal() && (saved.part === 'all' || DAY_PARTS.some((p) => p.id === saved.part))
    ? saved.part
    : partForHour(hourNow(tz)).id;
  const save = (part) => {
    choice = part;
    dayPartChoice = { part, date: todayLocal() };
    ctx.db.setSetting(PART_SETTING, dayPartChoice);
    ctx.refresh();
  };
  const showAll = choice === 'all';
  const idx = DAY_PARTS.findIndex((p) => p.id === choice);
  const toggle = button(showAll ? 'Show less' : 'Show all', () => {
    if (showAll) save(lastSinglePart || partForHour(hourNow(tz)).id);
    else { lastSinglePart = choice; save('all'); }
  }, 'btn small cal-parts-toggle');
  toggle.setAttribute('aria-pressed', String(showAll));

  // Every other part is a jump target: earlier parts stacked above the grid, later parts below.
  // Adjacent parts are normal size; parts further away are smaller and slightly muted.
  const navBtn = (part, i, dir) => {
    const n = partEventCount(days, part, tz);
    const far = Math.abs(i - idx) > 1;
    return h('button', {
      type: 'button', class: `btn small cal-part-nav cal-part-${dir}` + (far ? ' is-far' : ''), dataset: { part: part.id },
      'aria-label': `Go to ${part.label}, ${n} event${n === 1 ? '' : 's'}`,
      onclick: () => save(part.id),
    }, icon(dir === 'up' ? 'arrowUp' : 'arrowDown'), h('span', {}, `${part.label} (${n})`));
  };
  const before = showAll ? [] : DAY_PARTS.slice(0, idx).map((p, i) => navBtn(p, i, 'up'));
  const after = showAll ? [] : DAY_PARTS.slice(idx + 1).map((p, i) => navBtn(p, idx + 1 + i, 'down'));
  const current = showAll ? null : DAY_PARTS[idx];

  const label = h('span', { class: 'cal-part-current' }, showAll ? 'Full day' : current.label);
  const topBar = h('div', { class: 'cal-parts-bar cal-parts-bar-top' },
    h('div', { class: 'cal-part-jumps cal-part-jumps-up' }, before),
    label, h('span', { class: 'cal-parts-spacer' }), toggle);
  const bottomBar = h('div', { class: 'cal-parts-bar cal-parts-bar-bottom', hidden: after.length === 0 },
    h('div', { class: 'cal-part-jumps cal-part-jumps-down' }, after));

  const grid = calendarGrid(days, tz, { colorOf, range: showAll ? [0, 24] : [current.from, current.to] });
  grid.dataset.part = choice;
  return h('div', { class: 'cal-parts', dataset: { part: choice } },
    topBar,
    grid,
    bottomBar);
}

// Inline style carrying the calendar color as --cal-color (CSS falls back to the default pine).
const colorStyle = (colorOf, ev) => {
  const c = ev.calendarId ? colorOf(ev.calendarId) : null;
  return c ? `--cal-color:${c}` : null;
};

// Map calendarId -> color. App calendars use their saved color; the .env fallback ('env') gets the first palette color.
function calendarColors(calendars) {
  const map = new Map(calendars.map((c) => [c.id, c.color]));
  return (id) => map.get(id) || (calendars.length ? null : PALETTE[0].value);
}

// Inline warnings naming calendars that failed to load (or are showing a stale copy).
function calendarWarnings(calendars, r) {
  const names = new Map(calendars.map((c) => [c.id, c.name]));
  const out = [];
  for (const c of r.calendars || []) {
    if (c.ok && !c.stale) continue;
    const name = names.get(c.id) || (c.id === 'env' ? 'Calendar from .env' : 'A calendar');
    const text = c.ok
      ? `Couldn't refresh “${name}”, so it shows the last saved events.`
      : `Couldn't load “${name}”: ${c.error || 'unavailable'}`;
    out.push(h('p', { class: 'notice cal-warning', dataset: { id: c.id } }, icon('alert'), h('span', {}, text)));
  }
  return out;
}

// ---- Expanded month view -------------------------------------------------
// Expanded-view state (module scope, so it survives quiet re-renders).
let expandedView = null; // loaded from settings on first expanded render
let monthAnchor = null; // 'YYYY-MM-01' of the displayed month
let weeksStart = null; // 'YYYY-MM-DD' Sunday starting the displayed 2 weeks
let selectedDay = null; // 'YYYY-MM-DD' shown in the day panel, or null
let spanDays = null; // loaded from settings on first render
let windowOpen = false; // chevron beside Refresh: how far the load goes
const rangeCache = new Map(); // calendars + span -> response

const pad2 = (n) => String(n).padStart(2, '0');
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
function twoWeekRange(start) {
  return { start, end: ymdAdd(start, 13) };
}
function longDate(ymd) {
  return new Date(ymd + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
}
// The compact card and the expanded 3-day grid stay on today, tomorrow, and the day after.
function threeDays(days) {
  const list = days || [];
  const i = list.findIndex((d) => d.label === 'Today');
  if (i >= 0) return list.slice(i, i + 3);
  const today = todayLocal();
  const picked = list.filter((d) => d.date >= today && d.date <= ymdAdd(today, 2));
  return picked.length ? picked : list.slice(0, 3);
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

async function fetchGoogle(ctx, span, force) {
  const ns = new URLSearchParams(location.search).get('ns');
  const path = 'api/calendar.php' + (ns ? '?ns=' + encodeURIComponent(ns) : '');
  const key = `google|span:${span}`;
  if (!force && rangeCache.has(key)) return rangeCache.get(key);
  const r = await ctx.api(path, { body: { source: 'google', span, refresh: force || undefined } });
  if (r && r.ok) rangeCache.set(key, r);
  return r;
}

async function fetchWindow(ctx, requestList, span, force) {
  const key = `${JSON.stringify(requestList)}|span:${span}`;
  if (!force && rangeCache.has(key)) return rangeCache.get(key);
  const r = await ctx.api('api/calendar.php', { body: { calendars: requestList || undefined, span, refresh: force || undefined } });
  if (r && r.ok) rangeCache.set(key, r);
  return r;
}

function windowNote(ctx, win) {
  const select = h('select', {
    id: 'cal-span', class: 'cal-span-select',
    onchange: async (e) => {
      const n = Number(e.target.value);
      if (!SPAN_DAYS.includes(n) || n === spanDays) return;
      spanDays = n;
      await ctx.db.setSetting(SPAN_SETTING, n);
      forceRefresh = true;
      rangeCache.clear();
      ctx.refresh();
    },
  }, SPAN_DAYS.map((n) => h('option', { value: String(n) }, `Through ${longDate(ymdAdd(win.start, n - 1))}`)));
  select.value = String(normalizeSpan(spanDays));
  return h('p', { class: 'cal-window', id: 'cal-window' },
    'Refresh loads through ', h('b', {}, longDate(win.end)), '. ',
    h('label', { class: 'cal-window-further' }, 'Load further ', select));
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

// Keep the visible page overlapping the loaded window.
function clampCalendarPage(win, twoWeeks) {
  if (!win || !win.start || !win.end) return;
  if (twoWeeks) {
    if (!weeksStart) return;
    if (weeksStart > win.end) weeksStart = sundayOf(win.end);
    if (ymdAdd(weeksStart, 13) < win.start) weeksStart = sundayOf(win.start);
    return;
  }
  if (!monthAnchor) return;
  let range = monthGridRange(monthAnchor);
  if (range.start > win.end) monthAnchor = win.end.slice(0, 8) + '01';
  range = monthGridRange(monthAnchor);
  if (range.end < win.start) monthAnchor = win.start.slice(0, 8) + '01';
}

// Shared by the Month (6 weeks) and 2 weeks views: week-row grid + optional day panel.
// Days outside the loaded window are gray and locked. Prev/next stop at that window.
function monthView(ctx, r, view = 'month', colorOf = () => null, win = null) {
  const tz = r.timezone || undefined;
  const today = todayLocal();
  const byDate = new Map(r.days.map((d) => [d.date, d]));
  const twoWeeks = view === 'weeks';
  clampCalendarPage(win, twoWeeks);
  if (selectedDay && dateOutside(selectedDay, win)) selectedDay = null;
  const { start, end } = twoWeeks ? twoWeekRange(weeksStart) : monthGridRange(monthAnchor);
  const cellCount = twoWeeks ? 14 : 42;
  const maxEvents = 3; // Month and 2 weeks share the compact cell
  const monthKey = monthAnchor.slice(0, 7);
  const rerender = () => ctx.refresh();
  const nextStart = twoWeeks ? ymdAdd(start, 14) : monthGridRange(monthAdd(monthAnchor, 1)).start;
  const prevLocked = prevPageBlocked(start, win) ? `Not loaded before ${longDate(win.start)}` : '';
  const nextLocked = nextPageBlocked(nextStart, win) ? `Not loaded past ${longDate(win.end)}` : '';

  const nav = (label, iconName, fn, cls, locked = '') => iconButton(iconName, locked || label, locked ? () => {} : fn, cls, locked ? { disabled: true } : {});
  const toolbar = h('div', { class: 'cal-month-toolbar' },
    h('h3', { class: 'cal-month-title' }, twoWeeks ? rangeTitle(start, end) : monthName(monthAnchor)),
    nav(twoWeeks ? 'Previous 2 weeks' : 'Previous month', 'chevronLeft', () => {
      if (twoWeeks) weeksStart = ymdAdd(weeksStart, -14); else monthAnchor = monthAdd(monthAnchor, -1);
      rerender();
    }, 'cal-month-prev', prevLocked),
    nav(twoWeeks ? 'Next 2 weeks' : 'Next month', 'chevronRight', () => {
      if (twoWeeks) weeksStart = ymdAdd(weeksStart, 14); else monthAnchor = monthAdd(monthAnchor, 1);
      rerender();
    }, 'cal-month-next', nextLocked),
    button('Today', () => {
      if (twoWeeks) weeksStart = sundayOf(today); else monthAnchor = today.slice(0, 8) + '01';
      rerender();
    }, 'btn small cal-month-today'));

  const cells = [];
  for (let i = 0; i < cellCount; i++) {
    const date = ymdAdd(start, i);
    const unloaded = dateOutside(date, win);
    const day = byDate.get(date) || { date, events: [] };
    const events = unloaded ? [] : day.events;
    const shown = events.slice(0, maxEvents);
    const more = events.length - shown.length;
    const cls = ['cal-month-day'];
    if (unloaded) cls.push('is-unloaded');
    else if (!twoWeeks && date.slice(0, 7) !== monthKey) cls.push('is-outside');
    if (date === today) cls.push('is-today');
    if (date === selectedDay) cls.push('is-selected');
    cells.push(h('button', {
      type: 'button', class: cls.join(' '), dataset: { date }, 'aria-pressed': String(date === selectedDay),
      'aria-label': unloaded ? `${dayTitle(date)}, not loaded` : `${dayTitle(date)}, ${events.length} event${events.length === 1 ? '' : 's'}`,
      title: unloaded ? 'Not loaded' : null,
      disabled: unloaded ? true : null,
      onclick: () => { if (unloaded) return; selectedDay = date; rerender(); },
    },
      h('span', { class: 'cal-month-daynum' }, String(Number(date.slice(8, 10)))),
      h('span', { class: 'cal-month-events' },
        shown.map((ev) => h('span', { class: 'cal-month-event' + (ev.allDay ? ' is-allday' : ''), style: colorStyle(colorOf, ev), dataset: { calendar: ev.calendarId || null } },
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
      const target = ymdAdd(selectedDay, n);
      if (dateOutside(target, win)) return;
      selectedDay = target;
      if (twoWeeks) {
        if (selectedDay < start || selectedDay > end) weeksStart = sundayOf(selectedDay);
      } else if (selectedDay.slice(0, 7) !== monthAnchor.slice(0, 7)) {
        monthAnchor = selectedDay.slice(0, 8) + '01';
      }
      rerender();
    };
    const close = () => { selectedDay = null; rerender(); };
    const prevDay = dateOutside(ymdAdd(selectedDay, -1), win) ? `Not loaded before ${longDate(win.start)}` : '';
    const nextDay = dateOutside(ymdAdd(selectedDay, 1), win) ? `Not loaded past ${longDate(win.end)}` : '';
    panel = h('aside', { class: 'cal-day-panel', dataset: { date: selectedDay }, 'aria-label': dayTitle(selectedDay) },
      h('div', { class: 'cal-day-panel-head' },
        h('h3', { class: 'cal-day-panel-title' }, dayTitle(selectedDay)),
        nav('Previous day', 'chevronLeft', () => move(-1), 'cal-day-prev', prevDay),
        nav('Next day', 'chevronRight', () => move(1), 'cal-day-next', nextDay),
        nav('Close day', 'x', close, 'cal-day-close')),
      calendarGrid([day], tz, { headings: false, colorOf }));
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
  autoRefreshMs: 5 * 60 * 1000,
  beforeAutoRefresh() { rangeCache.clear(); },
  hasExpandedView: true, // distinct full-row layout; shows the expand toggle outside Customize
  title: 'Calendar',
  async render(el, ctx) {
    const force = forceRefresh;
    forceRefresh = false;
    takeGcalParam();
    const calendars = await loadCalendars(ctx.db);
    let google = { configured: false, connected: false, calendars: [], selected: [] };
    try { google = await ctx.api(googleUrl()); } catch (e) { google = { ...google, error: e.message }; }
    const enabled = calendars.filter((c) => c.enabled);
    const useGoogle = !!(google.connected && (google.selected || []).length);
    // null = no calendars saved in the app: let the server use the .env fallback.
    const requestList = calendars.length ? enabled.map((c) => ({ id: c.id, url: c.url })) : null;

    const refreshBtn = iconButton('refresh', 'Refresh calendar', () => {
      refreshBtn.classList.add('is-spinning');
      forceRefresh = true;
      ctx.refresh();
    }, 'calendar-refresh');
    const horizonBtn = iconButton('chevronDown', windowOpen ? 'Hide how far refresh loads' : 'How far refresh loads', () => {
      windowOpen = !windowOpen;
      ctx.refresh();
    }, 'cal-window-toggle' + (windowOpen ? ' is-on' : ''));
    horizonBtn.setAttribute('aria-expanded', String(windowOpen));
    horizonBtn.setAttribute('aria-controls', 'cal-window');
    const refreshPair = h('div', { class: 'cal-refresh-pair' }, refreshBtn, horizonBtn);
    // Opens Google Calendar in a new tab; styled like the other header icon buttons.
    const openGoogle = h('a', {
      class: 'btn icon-btn calendar-open-google', href: 'https://calendar.google.com/',
      target: '_blank', rel: 'noopener noreferrer',
      'aria-label': 'Open Google Calendar in a new tab', title: 'Open Google Calendar',
    }, icon('external'));
    const settings = calendarsPanel(ctx, calendars, { google });
    const gear = settingsToggle(settings, 'Calendar address');
    gear.classList.add('calendar-gear');
    ctx.setTools(refreshPair, openGoogle, gear);

    if (ctx.expanded && dayPartChoice === null) {
      dayPartChoice = (await ctx.db.getSetting(PART_SETTING, null)) || { part: null, date: null };
    }
    if (ctx.expanded && expandedView === null) {
      const saved = await ctx.db.getSetting(VIEW_SETTING, 'days');
      expandedView = EXPANDED_VIEWS.includes(saved) ? saved : 'days';
    }
    if (spanDays === null) spanDays = normalizeSpan(await ctx.db.getSetting(SPAN_SETTING, 56));
    const monthMode = ctx.expanded && (expandedView === 'month' || expandedView === 'weeks');
    if (monthMode && !monthAnchor) monthAnchor = todayLocal().slice(0, 8) + '01';
    if (monthMode && !weeksStart) weeksStart = sundayOf(todayLocal());

    let r;
    try {
      r = useGoogle
        ? await fetchGoogle(ctx, spanDays, force)
        : await fetchWindow(ctx, requestList, spanDays, force);
    } catch (e) {
      r = { ok: false, error: e.message };
    }
    if (!monthMode) setEscHandler(null);

    if (!r.ok && r.error === 'not_configured') {
      el.dataset.calendar = 'not-configured';
      gear.hidden = true; // the setup form is already on the card
      ctx.setTools(refreshBtn, openGoogle, gear);
      el.append(h('p', { class: 'cal-intro' }, 'Choose how to add a calendar.'), calendarsPanel(ctx, calendars, { setup: true, google }));
      return;
    }
    el.append(settings);
    if (!r.ok) {
      el.dataset.calendar = 'error';
      if (windowOpen) el.append(windowNote(ctx, resolvedWindow({ timezone: 'America/Los_Angeles' }, spanDays)));
      el.append(h('div', { class: 'state-error calendar-error' }, icon('alert'), h('p', {}, errorText(r.error || 'calendar unavailable')),
        h('div', { class: 'row' }, button('Retry', () => { forceRefresh = true; ctx.reload(); }, 'btn small'),
          button('Change address', () => { settings.hidden = false; settings.querySelector('input').focus(); }, 'btn small'))));
      return;
    }

    const win = resolvedWindow(r, spanDays);
    el.dataset.calendar = 'ready';
    el.dataset.loadedFrom = win.start;
    el.dataset.loadedThrough = win.end;
    el.dataset.span = String(win.spanDays);
    if (windowOpen) el.append(windowNote(ctx, win));
    const tz = r.timezone || undefined;
    const colorOf = calendarColors(useGoogle ? google.selected : calendars);
    const days3 = threeDays(r.days);
    if (r.noneEnabled) {
      el.append(h('p', { class: 'cal-empty cal-none-enabled' }, 'All calendars are turned off. Turn one on in the calendar settings.'));
      return;
    }
    if (ctx.expanded) {
      ctx.setTools(viewToggle(ctx), refreshPair, openGoogle, gear);
      if (monthMode) {
        // Expanded Month (6-week grid) or 2 weeks view, optional day panel with that day's hour grid.
        el.dataset.view = expandedView;
        el.append(monthView(ctx, r, expandedView, colorOf, win));
      } else {
        // Expanded (full-row) grid: one column per day; all-day events in a top band,
        // then an hour-row grid with timed events placed by start time.
        el.dataset.view = 'grid';
        el.append(partsGrid(ctx, days3, tz, colorOf));
      }
    } else {
      el.dataset.view = 'list';
      for (const day of days3) {
        el.append(h('section', { class: 'cal-day', dataset: { date: day.date } },
          dayHeading(day),
          day.events.length
            ? h('ul', { class: 'list cal-events' }, day.events.map((ev) => eventRow(ev, tz, colorOf)))
            : h('p', { class: 'cal-empty' }, 'No events')));
      }
    }
    el.append(...calendarWarnings(useGoogle ? google.selected : calendars, r));
    if (r.stale) {
      el.append(h('p', { class: 'notice' }, icon('info'), h('span', {}, 'Couldn\'t refresh, so this is the last saved calendar.')));
    }
  },
};
