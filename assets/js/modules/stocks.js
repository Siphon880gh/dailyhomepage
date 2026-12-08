import { h, emptyState, button, iconButton, settingsToggle, field, icon } from '../dom.js';
import { readStocksCache, writeStocksCache, isStocksCacheStale } from '../lib/stockCache.js';

const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'SPY'];
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const round2 = (n) => Math.round(n * 100) / 100;

// Set by manual refresh / Retry / saving symbols; consumed by the next render.
let forceRefresh = false;
const storage = () => { try { return window.sessionStorage; } catch (e) { return null; } };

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
  if (r) return { r, fetchedAt: null, source: 'network', error };
  throw new Error(error);
}

// Compute change and changePct for a given view ('1d', '3d', '1w').
// closeHistory = [{t,c}, ...] sorted oldest→newest (yesterday is last).
function changeFor(q, view) {
  if (view === '1d') return { change: q.change, changePct: q.changePct };
  const hist = q.closeHistory;
  const daysBack = view === '3d' ? 3 : 5; // 3D = 3 trading days back; 1W = 5 trading days back
  if (!Array.isArray(hist) || hist.length < daysBack) return { change: null, changePct: null };
  const base = hist[hist.length - daysBack].c;
  if (!base) return { change: null, changePct: null };
  const change = round2(q.current - base);
  const changePct = round2(change / base * 100);
  return { change, changePct };
}

const VIEW_LABELS = { '1d': 'Today', '3d': '3 Days', '1w': '1 Week' };
const VIEW_TITLES = { '1d': 'Today vs yesterday', '3d': 'Last 3 trading days', '1w': 'Last week (5 trading days)' };

export default {
  id: 'stocks',
  title: 'Stocks',
  async render(el, ctx) {
    const symbols = await ctx.db.getSetting('stocks.symbols', DEFAULT_SYMBOLS);
    let view = await ctx.db.getSetting('stocks.view', '1d');

    const refreshBtn = iconButton('refresh', 'Refresh quotes', () => { refreshBtn.classList.add('is-spinning'); refresh(); }, 'stocks-refresh');
    const refresh = () => { forceRefresh = true; ctx.refresh(); };
    const input = h('input', { type: 'text', name: 'symbols', value: symbols.join(', '), placeholder: 'AAPL, MSFT, SPY' });
    const settings = h('form', { class: 'form settings-panel stocks-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      const list = [...new Set(input.value.toUpperCase().split(/[\s,]+/).filter(Boolean))].slice(0, 15);
      await ctx.db.setSetting('stocks.symbols', list);
      refresh();
    } }, field('Watchlist (up to 15 symbols)', input), h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn small primary' }, 'Save watchlist')));
    const gear = settingsToggle(settings, 'Edit watchlist');
    ctx.setTools(refreshBtn, gear);

    if (!symbols.length) {
      settings.hidden = false;
      el.append(emptyState('Add ticker symbols to start a watchlist.', 'trending'), settings);
      return;
    }

    const { r, fetchedAt, source, error } = await loadQuotes(ctx, symbols);
    if (!r.ok && (r.error === 'missing_key' || r.error === 'invalid_key')) {
      el.append(h('div', { class: 'state-empty add-key' },
        h('span', { class: 'state-empty-icon' }, icon('key')),
        h('div', { class: 'state-empty-body' },
          h('p', {}, r.error === 'missing_key' ? 'Add a free Finnhub API key to see quotes.' : 'Finnhub rejected your API key. Check FINNHUB_KEY in .env.'),
          h('ol', { class: 'steps' },
            h('li', {}, 'Get a free key at ', h('a', { href: 'https://finnhub.io/register', target: '_blank', rel: 'noopener' }, 'finnhub.io/register')),
            h('li', {}, 'Copy ', h('code', {}, '.example.env'), ' to ', h('code', {}, '.env')),
            h('li', {}, 'Set ', h('code', {}, 'FINNHUB_KEY'), ', then reload')),
          h('p', { class: 'meta' }, 'Watchlist: ' + symbols.join(', ')))), settings);
      return;
    }
    if (!r.ok) throw new Error(r.error || 'stocks unavailable');
    el.dataset.source = source;

    const viewsEl = h('div', { class: 'stocks-views' });
    const tableEl = h('div');

    function renderViews() {
      viewsEl.replaceChildren(
        ...['1d', '3d', '1w'].map(v =>
          h('button', { type: 'button', class: 'chip' + (view === v ? ' active' : ''), title: VIEW_TITLES[v],
            onclick: async () => { view = v; await ctx.db.setSetting('stocks.view', v); renderViews(); renderTable(); } },
            { '1d': '1D', '3d': '3D', '1w': '1W' }[v])));
    }

    function renderTable() {
      const colLabel = VIEW_LABELS[view];
      tableEl.replaceChildren(
        h('table', { class: 'quotes' },
          h('thead', {}, h('tr', {},
            h('th', { scope: 'col' }, 'Symbol'),
            h('th', { scope: 'col', class: 'num' }, 'Price'),
            h('th', { scope: 'col', class: 'num' }, colLabel))),
          h('tbody', {}, r.quotes.map(q => {
            if (!q.ok) return h('tr', { class: 'quote-error', dataset: { symbol: q.symbol } },
              h('th', { scope: 'row' }, q.symbol), h('td', { colspan: '2', class: 'down' }, q.error));
            const { change, changePct } = changeFor(q, view);
            const hasData = change !== null;
            return h('tr', { dataset: { symbol: q.symbol } },
              h('th', { scope: 'row' }, q.symbol),
              h('td', { class: 'num', title: 'Previous close ' + fmt(q.prevClose) }, fmt(q.current)),
              h('td', { class: 'num' },
                hasData
                  ? [h('span', { class: 'change ' + (change >= 0 ? 'up' : 'down') },
                        icon(change >= 0 ? 'arrowUp' : 'arrowDown'),
                        fmt(Math.abs(changePct)) + '%'),
                     h('span', { class: 'change-abs' }, (change >= 0 ? '+' : '−') + fmt(Math.abs(change)))]
                  : '–'));
          }))));
    }

    el.append(settings, viewsEl, tableEl,
      h('p', { class: 'meta updated' }, `Prices as of ${clock(fetchedAt)}`),
      ...(source === 'stale-cache' ? [h('p', { class: 'notice stocks-stale' }, icon('info'), h('span', {}, `Couldn't refresh (${error}), so these are cached quotes. `), button('Retry', refresh, 'btn link small'))] : []));

    renderViews();
    renderTable();
  },
};
