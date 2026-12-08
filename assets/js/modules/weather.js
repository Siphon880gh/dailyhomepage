import { h, button } from '../dom.js';

const round = (n) => (typeof n === 'number' ? Math.round(n) : '–');
const dayName = (d, i) => (i === 0 ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }));

export default {
  id: 'weather',
  title: 'Weather',
  async render(el, ctx) {
    const city = await ctx.db.getSetting('weather.city', 'San Francisco');
    const unit = await ctx.db.getSetting('weather.unit', 'f');

    const cityInput = h('input', { type: 'text', name: 'city', class: 'grow', value: city, placeholder: 'City' });
    const unitSel = h('select', { name: 'unit' }, h('option', { value: 'f' }, '°F'), h('option', { value: 'c' }, '°C'));
    unitSel.value = unit;
    const settings = h('form', { class: 'row weather-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      await ctx.db.setSetting('weather.city', cityInput.value.trim() || 'San Francisco');
      await ctx.db.setSetting('weather.unit', unitSel.value);
      ctx.reload();
    } }, cityInput, unitSel, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'));
    ctx.setTools(button('⚙', () => { settings.hidden = !settings.hidden; }, 'btn link small'));

    const r = await ctx.api(`api/weather.php?city=${encodeURIComponent(city)}&unit=${unit}`);
    if (!r.ok) {
      // Keep the settings reachable when the city is wrong.
      el.append(h('div', { class: 'state-error' }, h('p', {}, 'Weather unavailable: ' + r.error),
        h('div', { class: 'row' }, button('Retry', () => ctx.reload()), button('Change city', () => { settings.hidden = false; }))), settings);
      return;
    }
    const loc = [r.location.name, r.location.region].filter(Boolean).join(', ');
    el.append(settings,
      h('div', { class: 'weather-now' },
        h('div', { class: 'weather-temp' }, round(r.current.temp) + r.units.temp),
        h('div', {}, h('strong', {}, r.current.text), h('div', { class: 'small muted' }, loc),
          h('div', { class: 'small muted' }, `Feels ${round(r.current.feels)}${r.units.temp} · Wind ${round(r.current.wind)} ${r.units.wind}`))),
      h('div', { class: 'weather-days' }, r.days.map((d, i) => h('div', { class: 'weather-day' },
        h('div', { class: 'small muted' }, dayName(d.date, i)), h('div', {}, d.text),
        h('div', { class: 'small' }, `${round(d.hi)}° / ${round(d.lo)}°`), d.precip != null ? h('div', { class: 'small muted' }, `☂ ${d.precip}%`) : null))),
      h('p', { class: 'small muted updated' }, (r.stale ? 'Offline — showing cached data from ' : 'Updated ') + new Date(r.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
  },
};
