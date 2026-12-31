import { h, button, iconButton, settingsToggle, field, icon } from '../dom.js';
import { weatherIcon } from '../icons.js';
import {
  resolveCities, parseCities, clampIndex, hourlyUrl, localHour, rainAmount, rainShown,
  localHourKey, upcomingHours, isNightAt, trendY, rangeBar, tempColor,
} from '../lib/weather.js';

const round = (n) => (typeof n === 'number' ? Math.round(n) : '–');
// 60% and above is a likely-rain chance: solid blue badge. Below that, blue text.
const rainChanceClass = (p) => (typeof p === 'number' && p >= 60 ? ' is-wet' : '');
const dayName = (d, i) => (i === 0 ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }));
const fullDayName = (d, i) => (i === 0 ? 'today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' }));
const shortCity = (c) => c.split(',')[0].trim();
const hourLabel = (hr) => (hr === 0 ? '12 AM' : hr < 12 ? `${hr} AM` : hr === 12 ? '12 PM' : `${hr - 12} PM`);
const clockLabel = (hhmm) => {
  if (!hhmm) return '–';
  const [hh, mm] = hhmm.split(':').map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
};

// Expanded (full-row) layout, right of the current conditions:
// 1. "Next 24 hours": a horizontally scrollable strip of equal columns (time, icon, temperature on a
//    trend line, chance of rain, rain amount), starting with a highlighted "Now".
// 2. "7-day forecast": one aligned row per day (name, icon, rain chance and amount, low, range bar, high).
//    Each bar sits on the week's coldest-to-warmest scale, and today's bar marks the current temperature.
const TREND_TOP = 22, TREND_BOTTOM = 44; // px inside each column's trend cell (labels sit above the dot)

function hourlyStrip(r, hourKey, rainUnit) {
  const hours = upcomingHours(r.hourly, hourKey, 24);
  if (!hours.length) return h('p', { class: 'meta' }, 'Hourly forecast unavailable.');
  const temps = hours.map((x) => x.temp).filter((t) => typeof t === 'number');
  const min = Math.min(...temps), max = Math.max(...temps);
  const y = (t) => trendY(t, min, max, TREND_TOP, TREND_BOTTOM);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const showHourRain = hours.some((x) => rainShown(x.rain, rainUnit));

  const cols = hours.map((x, i) => {
    const night = isNightAt(x.time, r.days);
    const ic = weatherIcon(x.code, night);
    const yy = y(x.temp);
    const prev = i > 0 ? y(hours[i - 1].temp) : null;
    const next = i < hours.length - 1 ? y(hours[i + 1].temp) : null;
    // Each column draws its half of the line to each neighbour, so equal columns join seamlessly.
    const trend = svg('svg', { class: 'weather-trend', 'aria-hidden': 'true' });
    if (prev !== null) trend.append(svg('line', { x1: '0', y1: String((prev + yy) / 2), x2: '50%', y2: String(yy) }));
    if (next !== null) trend.append(svg('line', { x1: '50%', y1: String(yy), x2: '100%', y2: String((next + yy) / 2) }));
    trend.append(svg('circle', { cx: '50%', cy: String(yy), r: i === 0 ? '3.5' : '2.5' }));
    const label = svg('text', { x: '50%', y: String(yy - 8), 'text-anchor': 'middle' });
    label.textContent = round(x.temp) + '°';
    trend.append(label);
    const wet = x.precip != null && x.precip >= 10;
    const amount = rainShown(x.rain, rainUnit);
    // Midnight shows the new day's name so the strip reads across days.
    const time = i === 0 ? 'Now' : x.hour === 0 ? dayName(String(x.time).slice(0, 10), 1) : hourLabel(x.hour);
    return h('div', {
      class: 'weather-hour' + (i === 0 ? ' is-now' : '') + (x.hour === 0 && i > 0 ? ' is-midnight' : ''), role: 'listitem',
      'aria-label': `${time}: ${round(x.temp)}°, ${x.text || ''}${x.precip != null ? `, ${x.precip}% chance of rain` : ''}${amount ? `, ${amount} rain` : ''}`,
    },
    h('span', { class: 'weather-hour-label' }, time),
    h('span', { class: 'weather-icon small is-' + ic }, icon(ic)),
    trend,
    h('span', { class: 'weather-hour-precip' + rainChanceClass(x.precip) }, wet ? x.precip + '%' : ''),
    showHourRain ? h('span', { class: 'weather-hour-rain' }, amount || '') : null);
  });

  const track = h('div', { class: 'weather-hourly-track', role: 'list', 'aria-label': 'Hourly forecast for the next 24 hours' }, cols);
  const scroller = h('div', { class: 'weather-hourly-scroll', tabindex: '0' }, track);
  const page = (dir) => scroller.scrollBy({ left: dir * Math.max(120, scroller.clientWidth - 112), behavior: 'smooth' });
  const back = iconButton('chevronLeft', 'Earlier hours', () => page(-1), 'small weather-hourly-nav');
  const fwd = iconButton('chevronRight', 'Later hours', () => page(1), 'small weather-hourly-nav');
  const sync = () => {
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    back.disabled = scroller.scrollLeft <= 1;
    fwd.disabled = scroller.scrollLeft >= maxScroll - 1;
    scroller.classList.toggle('has-more-left', !back.disabled);
    scroller.classList.toggle('has-more-right', !fwd.disabled);
  };
  scroller.addEventListener('scroll', sync, { passive: true });
  requestAnimationFrame(sync);
  return h('section', { class: 'weather-hourly-section' },
    h('div', { class: 'weather-sub-row' }, h('h4', { class: 'weather-sub' }, 'Next 24 hours'), h('div', { class: 'weather-hourly-navs' }, back, fwd)),
    scroller);
}

function weekList(r, unit, rainUnit) {
  const lows = r.days.map((d) => d.lo).filter((t) => typeof t === 'number');
  const highs = r.days.map((d) => d.hi).filter((t) => typeof t === 'number');
  const min = Math.min(...lows), max = Math.max(...highs);
  const pct = (v) => Math.min(100, Math.max(0, ((v - min) / (max - min || 1)) * 100));
  return h('section', { class: 'weather-week-section' },
    h('h4', { class: 'weather-sub' }, `${r.days.length}-day forecast`),
    h('ul', { class: 'weather-week' }, r.days.map((d, i) => {
      const ic = weatherIcon(d.code);
      const bar = rangeBar(d.lo, d.hi, min, max);
      const now = i === 0 && typeof r.current.temp === 'number'
        ? h('span', { class: 'weather-bar-now', style: `left: ${pct(r.current.temp)}%`, title: `Now ${round(r.current.temp)}°` })
        : null;
      const amount = rainShown(d.rain, rainUnit);
      const chance = d.precip != null && d.precip >= 10;
      return h('li', { class: 'weather-week-day' + (i === 0 ? ' is-today' : '') },
        h('span', { class: 'weather-week-name' }, dayName(d.date, i)),
        h('span', { class: 'weather-icon small is-' + ic, title: d.text }, icon(ic)),
        h('span', { class: 'sr-only' }, d.text),
        h('span', { class: 'weather-week-rain' },
          chance || amount
            ? h('span', { class: 'weather-week-precip' + rainChanceClass(d.precip) },
              chance ? [icon('umbrella'), d.precip + '%'] : '')
            : '',
          amount ? h('span', { class: 'weather-week-amount' }, amount) : ''),
        h('span', { class: 'weather-week-lo', 'aria-label': 'Low ' + round(d.lo) + '°' }, round(d.lo) + '°'),
        h('span', { class: 'weather-bar', 'aria-hidden': 'true' },
          h('span', { class: 'weather-bar-fill', style: `left: ${bar.left}%; width: ${bar.width}%; background: linear-gradient(90deg, ${tempColor(d.lo, unit)}, ${tempColor(d.hi, unit)})` }),
          now),
        h('span', { class: 'weather-week-hi', 'aria-label': 'High ' + round(d.hi) + '°' }, round(d.hi) + '°'));
    })));
}

function expandedLayout(r, unit) {
  const rainUnit = r.units.rain || (unit === 'c' ? 'mm' : 'in');
  return h('div', { class: 'weather-expanded' },
    hourlyStrip(r, localHourKey(r.location.timezone), rainUnit),
    weekList(r, unit, rainUnit));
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
      return h('div', { class: 'weather-rain' },
        h('span', { class: 'weather-rain-pct' + rainChanceClass(d.precip) }, icon('umbrella'), (d.precip ?? '–') + '%'),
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
            h('span', { class: 'meta-item' }, icon('wind'), `${round(r.current.wind)} ${r.units.wind}`)),
          ctx.expanded && today && today.sunrise
            ? h('div', { class: 'meta weather-sun' }, h('span', { class: 'meta-item' }, 'Sunrise ' + clockLabel(today.sunrise)), h('span', { class: 'meta-item' }, 'Sunset ' + clockLabel(today.sunset)))
            : '')),
      rainView && today
        ? h('div', { class: 'weather-rain-today' },
          h('span', { class: 'weather-rain-today-pct' + rainChanceClass(today.precip) }, icon('umbrella'), (today.precip ?? '–') + '%'),
          h('span', { class: 'weather-rain-today-text' },
            h('strong', {}, 'Chance of rain today'),
            h('span', {}, [
              rainAmount(today.rain, rainUnit) && today.rain > 0 ? rainAmount(today.rain, rainUnit) + ' expected' : 'No rain expected',
              today.rainHours > 0 ? round(today.rainHours) + ' h of rain' : null,
              r.current.rain > 0 ? 'raining now' : null,
            ].filter(Boolean).join(' · '))))
        : '', // el.append() would print null
      h('ul', { class: 'weather-days' + (rainView ? ' is-rain-view' : '') }, r.days.slice(0, 3).map((d, i) => {
        const ic = weatherIcon(d.code);
        return h('li', { class: 'weather-day' },
          h('span', { class: 'weather-day-name' }, dayName(d.date, i)),
          rainView ? dayRain(d) : null,
          h('span', { class: 'weather-icon small is-' + ic, title: d.text }, icon(ic)),
          h('span', { class: 'sr-only' }, d.text),
          h('span', { class: 'weather-range' }, h('strong', {}, round(d.hi) + '°'), ' ', h('span', { class: 'lo' }, round(d.lo) + '°')),
          !rainView && d.precip != null ? h('span', { class: 'meta-item precip' + rainChanceClass(d.precip) }, icon('umbrella'), d.precip + '%') : null,
          hourlyLink(d, i, 'weather-hourly'));
      })),
      ctx.expanded ? expandedLayout(r, unit) : '',
      h('p', { class: 'meta updated' }, (r.stale ? 'Offline. Showing data from ' : 'Updated ') + new Date(r.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
    el.classList.toggle('is-expanded', !!ctx.expanded);
  },
};
