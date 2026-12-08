import { h, emptyState, button } from '../dom.js';
import { readStocksCache, writeStocksCache, isStocksCacheStale } from '../lib/stockCache.js';

const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'SPY'];
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// Set by manual refresh / Retry / saving symbols; consumed by the next render.
let forceRefresh = false;
const storage = () => { try { return window.sessionStorage; } catch (e) { return null; } };

// Session cache: use fresh cached quotes without a request; otherwise fetch.
// If the fetch fails and cached quotes exist, show them with a notice.
async function loadQuotes(ctx, symbols) {
  const store = storage();
  const cached = store ? readStocksCache(store, symbols) : null;
  const force = forceRefresh;
  forceRefresh = false;
  if (!force && cached && !isStocksCacheStale(cached.fetchedAt)) {
    return { r: cached.payload, fetchedAt: cached.fetchedAt, source: 'cache', error: null };
  }
  let r = null, error = null;
  try {
    r = await ctx.api('api/stocks.php?symbols=' + encodeURIComponent(symbols.join(',')) + (force ? '&refresh=1' : ''));
    if (!r.ok) error = r.error || 'stocks unavailable';
  } catch (e) {
    error = e.message;
  }
  if (!error) {
    const fetchedAt = Number.isFinite(r.fetchedAt) ? r.fetchedAt : Date.now();
    if (store) writeStocksCache(store, symbols, r, fetchedAt);
    return { r, fetchedAt, source: 'network', error: null };
  }
  if (cached) return { r: cached.payload, fetchedAt: cached.fetchedAt, source: 'stale-cache', error };
  if (r) return { r, fetchedAt: null, source: 'network', error }; // missing_key / invalid_key
  throw new Error(error);
}

export default {
  id: 'stocks',
  title: 'Stocks',
  async render(el, ctx) {
    const symbols = await ctx.db.getSetting('stocks.symbols', DEFAULT_SYMBOLS);
    const refresh = () => { forceRefresh = true; ctx.refresh(); };
    const input = h('input', { type: 'text', name: 'symbols', class: 'grow', value: symbols.join(', '), placeholder: 'AAPL, MSFT, SPY' });
    const settings = h('form', { class: 'row stocks-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      const list = [...new Set(input.value.toUpperCase().split(/[\s,]+/).filter(Boolean))].slice(0, 15);
      await ctx.db.setSetting('stocks.symbols', list);
      refresh();
    } }, input, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'));
    ctx.setTools(
      button('↻', refresh, 'btn link small stocks-refresh'),
      button('⚙', () => { settings.hidden = !settings.hidden; }, 'btn link small'));

    if (!symbols.length) {
      settings.hidden = false;
      el.append(emptyState('Add ticker symbols to your watchlist.'), settings);
      return;
    }
    const { r, fetchedAt, source, error } = await loadQuotes(ctx, symbols);
    if (!r.ok && (r.error === 'missing_key' || r.error === 'invalid_key')) {
      el.append(h('div', { class: 'state-empty add-key' },
        h('p', {}, r.error === 'missing_key' ? 'Add a free Finnhub API key to see quotes.' : 'Your Finnhub API key was rejected.'),
        h('ol', { class: 'small' },
          h('li', {}, 'Get a free key at ', h('a', { href: 'https://finnhub.io/register', target: '_blank', rel: 'noopener' }, 'finnhub.io/register')),
          h('li', {}, 'Copy ', h('code', {}, '.example.env'), ' to ', h('code', {}, '.env')),
          h('li', {}, 'Set ', h('code', {}, 'FINNHUB_KEY'), ', then reload')),
        h('p', { class: 'small muted' }, 'Watchlist: ' + symbols.join(', '))), settings);
      return;
    }
    if (!r.ok) throw new Error(r.error || 'stocks unavailable');
    el.dataset.source = source;
    el.append(settings, h('table', { class: 'quotes' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Symbol'), h('th', {}, 'Today'), h('th', {}, 'Yesterday'), h('th', {}, 'Change'))),
      h('tbody', {}, r.quotes.map((q) => q.ok
        ? h('tr', { dataset: { symbol: q.symbol } }, h('td', {}, h('strong', {}, q.symbol)), h('td', {}, fmt(q.current)), h('td', { class: 'muted' }, fmt(q.prevClose)),
          h('td', { class: q.change >= 0 ? 'up' : 'down' }, `${q.change >= 0 ? '+' : ''}${fmt(q.change)} (${q.changePct >= 0 ? '+' : ''}${fmt(q.changePct)}%)`))
        : h('tr', { class: 'quote-error', dataset: { symbol: q.symbol } }, h('td', {}, h('strong', {}, q.symbol)), h('td', { colspan: '3', class: 'small down' }, q.error))))),
    h('p', { class: 'small muted updated' }, `Today = latest price, Yesterday = previous close · as of ${clock(fetchedAt)}`),
    ...(source === 'stale-cache' ? [h('p', { class: 'notice stocks-stale' }, `Couldn't refresh (${error}); showing cached quotes. `, button('Retry', refresh, 'btn link small'))] : []));
  },
};
