import { h, button, iconButton, settingsToggle, field, icon } from '../dom.js';
import { weatherIcon } from '../icons.js';
import { resolveCities, parseCities, clampIndex, hourlyUrl, localHour, rainAmount } from '../lib/weather.js';

const round = (n) => (typeof n === 'number' ? Math.round(n) : '–');
const dayName = (d, i) => (i === 0 ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }));
const fullDayName = (d, i) => (i === 0 ? 'today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' }));
const shortCity = (c) => c.split(',')[0].trim();

const hourLabel = (hr) => (hr === 0 ? '12 AM' : hr < 12 ? `${hr} AM` : hr === 12 ? '12 PM' : `${hr - 12} PM`);
const clockLabel = (hhmm) => {
  if (!hhmm) return '–';
  const [hh, mm] = hhmm.split(':').map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
};

// Expanded (full-row) layout: current conditions on the left, then today's hourly strip
// and the multi-day forecast with sunrise/sunset across the width.
function expandedLayout(r) {
  const hourly = Array.isArray(r.hourly) ? r.hourly : [];
  const strip = hourly.length
    ? h('div', { class: 'weather-hourly-strip', role: 'list', 'aria-label': "Today's hourly forecast" }, hourly.map((x) => {
      const ic = weatherIcon(x.code, x.hour < 6 || x.hour >= 18);
      return h('div', { class: 'weather-hour', role: 'listitem' },
        h('span', { class: 'weather-hour-label' }, hourLabel(x.hour)),
        h('span', { class: 'weather-icon small is-' + ic }, icon(ic)),
        h('strong', { class: 'weather-hour-temp' }, round(x.temp) + '°'),
        x.precip != null ? h('span', { class: 'meta-item precip' + (x.precip >= 40 ? ' is-wet' : '') }, x.precip + '%') : null);
    }))
    : h('p', { class: 'meta' }, 'Hourly forecast unavailable.');
  const days = h('ul', { class: 'weather-days weather-days-expanded' }, r.days.map((d, i) => {
    const ic = weatherIcon(d.code);
    return h('li', { class: 'weather-day' },
      h('span', { class: 'weather-day-name' }, dayName(d.date, i)),
      h('span', { class: 'weather-icon small is-' + ic, title: d.text }, icon(ic)),
      h('span', { class: 'weather-day-text' }, d.text),
      h('span', { class: 'weather-range' }, h('strong', {}, round(d.hi) + '°'), ' ', h('span', { class: 'lo' }, round(d.lo) + '°')),
      d.precip != null ? h('span', { class: 'meta-item precip' + (d.precip >= 40 ? ' is-wet' : '') }, icon('umbrella'), d.precip + '%') : null,
      h('span', { class: 'meta weather-sun' }, `Sunrise ${clockLabel(d.sunrise)} · Sunset ${clockLabel(d.sunset)}`));
  }));
  return h('div', { class: 'weather-expanded' },
    h('div', { class: 'weather-expanded-main' },
      h('h4', { class: 'weather-sub' }, 'Today by hour'), strip),
    h('div', { class: 'weather-expanded-days' },
      h('h4', { class: 'weather-sub' }, `${r.days.length}-day forecast`), days));
}

export default {
  id: 'weather',
  hasExpandedView: true, // distinct full-row layout; shows the expand toggle outside Customize
  title: 'Weather',
  async render(el, ctx) {
    const cities = resolveCities(await ctx.db.getSetting('weather.cities', null), await ctx.db.getSetting('weather.city', null));
    const active = clampIndex(await ctx.db.getSetting('weather.active', 0), cities.length);
    const city = cities[active];
    const unit = await ctx.db.getSetting('weather.unit', 'f');
    const rainView = !!(await ctx.db.getSetting('weather.rainView', false));

    const citiesInput = h('textarea', { name: 'cities', rows: String(Math.max(2, cities.length + 1)), placeholder: 'San Francisco\nMonterey Park, CA' }, cities.join('\n'));
    const unitSel = h('select', { name: 'unit' }, h('option', { value: 'f' }, '°F'), h('option', { value: 'c' }, '°C'));
    unitSel.value = unit;
    const settings = h('form', { class: 'form settings-panel weather-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      const list = parseCities(citiesInput.value);
      const next = list.length ? list : resolveCities(null, null);
      await ctx.db.setSetting('weather.cities', next);
      // Stay on the same city if it survived the edit.
      const keep = next.findIndex((c) => c.toLowerCase() === city.toLowerCase());
      await ctx.db.setSetting('weather.active', keep >= 0 ? keep : 0);
      await ctx.db.setSetting('weather.unit', unitSel.value);
      ctx.reload();
    } },
    h('div', { class: 'form-grid form-grid-city' },
      field('Locations (one per line, e.g. "Monterey Park, CA")', citiesInput),
      field('Units', unitSel)),
    h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn small primary' }, 'Save')));
    const gear = settingsToggle(settings, 'Weather settings');

    const rainBtn = iconButton('umbrella', rainView ? 'Rain view on' : 'Rain view off', async () => {
      await ctx.db.setSetting('weather.rainView', !rainView);
      ctx.refresh();
    }, 'weather-rain-toggle' + (rainView ? ' is-on' : ''), { 'aria-pressed': String(rainView) });
    ctx.setTools(rainBtn, gear);

    const switcher = cities.length > 1
      ? h('div', { class: 'weather-cities', role: 'group', 'aria-label': 'Location' },
        ...cities.map((c, i) => h('button', {
          type: 'button', class: 'chip weather-city' + (i === active ? ' active' : ''), title: c,
          'aria-pressed': String(i === active),
          onclick: async () => { if (i === active) return; await ctx.db.setSetting('weather.active', i); ctx.reload(); },
        }, shortCity(c))))
      : null;

    const r = await ctx.api(`api/weather.php?city=${encodeURIComponent(city)}&unit=${unit}`);
    if (!r.ok) {
      // Keep the settings and other locations reachable when a city is wrong.
      el.append(switcher || '', h('div', { class: 'state-error', role: 'alert' }, icon('alert'),
        h('div', { class: 'state-error-body' }, h('p', {}, `No weather for "${city}": ` + r.error),
          h('div', { class: 'row' }, button('Retry', () => ctx.reload(), 'btn small', 'refresh'), button('Change city', () => { if (settings.hidden) gear.click(); }, 'btn small link')))), settings);
      return;
    }
    const hour = new Date().getHours();
    const night = hour < 6 || hour >= 18;
    const loc = [r.location.name, r.location.region].filter(Boolean).join(', ');
    const nowIcon = weatherIcon(r.current.code, night);
    const hourNow = localHour(r.location.timezone);
    const rainUnit = r.units.rain || (unit === 'c' ? 'mm' : 'in');
    const today = r.days[0];

    const hourlyLink = (d, i, cls) => {
      const url = hourlyUrl(r.location, i, hourNow);
      return url ? h('a', {
        class: cls, href: url, target: '_blank', rel: 'noopener',
        title: `Hourly forecast for ${fullDayName(d.date, i)} in ${r.location.name}`,
        'aria-label': `Hourly forecast for ${fullDayName(d.date, i)} in ${r.location.name} (opens in a new tab)`,
      }, icon('clock'), h('span', {}, 'Hourly')) : null;
    };

    // Rain view: chance of rain leads every day; amount and hours follow it.
    const dayRain = (d) => {
      const amount = rainAmount(d.rain, rainUnit);
      return h('div', { class: 'weather-rain' + (d.precip >= 40 ? ' is-wet' : '') },
        h('span', { class: 'weather-rain-pct' }, icon('umbrella'), (d.precip ?? '–') + '%'),
        h('span', { class: 'weather-rain-detail' },
          amount && d.rain > 0 ? amount : 'No rain',
          d.rainHours > 0 ? ' · ' + round(d.rainHours) + ' h' : ''));
    };

    el.append(settings,
      switcher || '',
      h('div', { class: 'weather-now' },
        h('span', { class: 'weather-icon is-' + nowIcon }, icon(nowIcon)),
        h('div', { class: 'weather-temp' }, round(r.current.temp), h('span', { class: 'weather-unit' }, r.units.temp)),
        h('div', { class: 'weather-desc' }, h('strong', {}, r.current.text), h('div', { class: 'meta' }, loc),
          h('div', { class: 'meta weather-extra' },
            h('span', { class: 'meta-item' }, 'Feels ' + round(r.current.feels) + '°'),
            h('span', { class: 'meta-item' }, icon('wind'), `${round(r.current.wind)} ${r.units.wind}`)))),
      rainView && today
        ? h('div', { class: 'weather-rain-today' + (today.precip >= 40 ? ' is-wet' : '') },
          h('span', { class: 'weather-rain-today-pct' }, icon('umbrella'), (today.precip ?? '–') + '%'),
          h('span', { class: 'weather-rain-today-text' },
            h('strong', {}, 'Chance of rain today'),
            h('span', {}, [
              rainAmount(today.rain, rainUnit) && today.rain > 0 ? rainAmount(today.rain, rainUnit) + ' expected' : 'No rain expected',
              today.rainHours > 0 ? round(today.rainHours) + ' h of rain' : null,
              r.current.rain > 0 ? 'raining now' : null,
            ].filter(Boolean).join(' · '))))
        : '', // el.append() would print null
      h('ul', { class: 'weather-days' + (rainView ? ' is-rain-view' : '') }, r.days.map((d, i) => {
        const ic = weatherIcon(d.code);
        return h('li', { class: 'weather-day' },
          h('span', { class: 'weather-day-name' }, dayName(d.date, i)),
          rainView ? dayRain(d) : null,
          h('span', { class: 'weather-icon small is-' + ic, title: d.text }, icon(ic)),
          h('span', { class: 'sr-only' }, d.text),
          h('span', { class: 'weather-range' }, h('strong', {}, round(d.hi) + '°'), ' ', h('span', { class: 'lo' }, round(d.lo) + '°')),
          !rainView && d.precip != null ? h('span', { class: 'meta-item precip' + (d.precip >= 40 ? ' is-wet' : '') }, icon('umbrella'), d.precip + '%') : null,
          hourlyLink(d, i, 'weather-hourly'));
      })),
      ctx.expanded ? expandedLayout(r) : '',
      h('p', { class: 'meta updated' }, (r.stale ? 'Offline. Showing data from ' : 'Updated ') + new Date(r.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
    el.classList.toggle('is-expanded', !!ctx.expanded);
  },
};
