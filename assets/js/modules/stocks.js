import { h, emptyState, button } from '../dom.js';

const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'SPY'];
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');

export default {
  id: 'stocks',
  title: 'Stocks',
  async render(el, ctx) {
    const symbols = await ctx.db.getSetting('stocks.symbols', DEFAULT_SYMBOLS);
    const input = h('input', { type: 'text', name: 'symbols', class: 'grow', value: symbols.join(', '), placeholder: 'AAPL, MSFT, SPY' });
    const settings = h('form', { class: 'row stocks-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      const list = [...new Set(input.value.toUpperCase().split(/[\s,]+/).filter(Boolean))].slice(0, 15);
      await ctx.db.setSetting('stocks.symbols', list);
      ctx.reload();
    } }, input, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'));
    ctx.setTools(button('⚙', () => { settings.hidden = !settings.hidden; }, 'btn link small'));

    if (!symbols.length) {
      settings.hidden = false;
      el.append(emptyState('Add ticker symbols to your watchlist.'), settings);
      return;
    }
    const r = await ctx.api('api/stocks.php?symbols=' + encodeURIComponent(symbols.join(',')));
    if (!r.ok && (r.error === 'missing_key' || r.error === 'invalid_key')) {
      el.append(h('div', { class: 'state-empty add-key' },
        h('p', {}, r.error === 'missing_key' ? 'Add a free Finnhub API key to see quotes.' : 'Your Finnhub API key was rejected.'),
        h('ol', { class: 'small' },
          h('li', {}, 'Get a free key at ', h('a', { href: 'https://finnhub.io/register', target: '_blank', rel: 'noopener' }, 'finnhub.io/register')),
          h('li', {}, 'Copy ', h('code', {}, 'config.example.php'), ' to ', h('code', {}, 'config.php')),
          h('li', {}, 'Set ', h('code', {}, "'finnhub_key'"), ', then reload')),
        h('p', { class: 'small muted' }, 'Watchlist: ' + symbols.join(', '))), settings);
      return;
    }
    if (!r.ok) throw new Error(r.error || 'stocks unavailable');
    el.append(settings, h('table', { class: 'quotes' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Symbol'), h('th', {}, 'Today'), h('th', {}, 'Yesterday'), h('th', {}, 'Change'))),
      h('tbody', {}, r.quotes.map((q) => q.ok
        ? h('tr', { dataset: { symbol: q.symbol } }, h('td', {}, h('strong', {}, q.symbol)), h('td', {}, fmt(q.current)), h('td', { class: 'muted' }, fmt(q.prevClose)),
          h('td', { class: q.change >= 0 ? 'up' : 'down' }, `${q.change >= 0 ? '+' : ''}${fmt(q.change)} (${q.changePct >= 0 ? '+' : ''}${fmt(q.changePct)}%)`))
        : h('tr', { class: 'quote-error', dataset: { symbol: q.symbol } }, h('td', {}, h('strong', {}, q.symbol)), h('td', { colspan: '3', class: 'small down' }, q.error))))),
    h('p', { class: 'small muted updated' }, 'Today = latest price, Yesterday = previous close · ' + new Date(r.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
  },
};
