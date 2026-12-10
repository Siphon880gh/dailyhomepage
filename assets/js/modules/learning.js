import { h, emptyState, button, iconButton, field, disclosure } from '../dom.js';
import { uid, dateKey } from '../lib/util.js';
import { weekTotals, formatMinutes, dayGroups, dayLabel, statsUrl, fetchLearningStats, appsSummaryText, todayText } from '../lib/learning.js';
import { getToken } from '../db.js';

const DAYS_STEP = 7; // days with sessions shown at first, and added per "Show older days"
const STATS_TTL = 2 * 60 * 1000;
let daysShown = DAYS_STEP; // survives re-renders this session
let statsCache = null; // { at, result } so logging a session doesn't refetch the apps

const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

async function learningStats(config, force) {
  if (!force && statsCache && Date.now() - statsCache.at < STATS_TTL) return statsCache.result;
  const result = await fetchLearningStats(statsUrl(config.learningDashboardUrl, tz()), getToken());
  statsCache = { at: Date.now(), result };
  return result;
}

const STATUS_CLASS = { behind: 'is-behind', stalled: 'is-stalled', 'on-pace': 'is-ok', ahead: 'is-ok' };
const REASON_TEXT = {
  'token-required': 'The learning dashboard needs the access token. Use the same value for LEARNING_TOKEN (dashboard .env) and DATA_TOKEN (this app\'s .env), then paste it once in this browser.',
  'token-rejected': 'The learning dashboard didn\'t accept this browser\'s token. LEARNING_TOKEN and DATA_TOKEN need the same value.',
  'not-configured': 'The learning dashboard has no LEARNING_TOKEN on this server, so it only answers on localhost.',
  unreachable: 'Couldn\'t reach the learning dashboard.',
};

function appsSection(result, dashboardHref, today) {
  const title = h('h3', { class: 'group-title' }, 'Learning apps');
  const open = dashboardHref ? h('a', { class: 'learn-apps-open', href: dashboardHref }, 'Open dashboard') : null;
  const head = h('div', { class: 'learn-apps-head' }, title, open);
  if (!result.ok) return h('section', { class: 'learn-apps', dataset: { state: result.reason } }, head, h('p', { class: 'learn-apps-note' }, REASON_TEXT[result.reason] || REASON_TEXT.unreachable));
  const { summary, apps } = result.data;
  if (!apps.length) {
    return h('section', { class: 'learn-apps', dataset: { state: 'empty' } }, head,
      h('p', { class: 'learn-apps-note' }, 'No tracked apps yet. Study in an app, then open the learning dashboard once so it saves your progress.'));
  }
  return h('section', { class: 'learn-apps', dataset: { state: 'ready' } }, head,
    h('p', { class: 'learn-apps-summary', id: 'learning-apps-summary' }, appsSummaryText(summary)),
    h('ul', { class: 'list learn-apps-list' }, apps.map((a) => {
      const meta = [todayText(a), a.streak && a.streak.current ? a.streak.current + '-day streak' : '',
        a.stale ? 'as of ' + dayLabel(String(a.syncedAt).slice(0, 10), today).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase()) : ''].filter(Boolean);
      return h('li', { dataset: { app: a.id, status: a.status } },
        h('div', { class: 'grow' },
          a.href ? h('a', { class: 'entry-topic', href: a.href }, a.name) : h('span', { class: 'entry-topic' }, a.name),
          meta.length ? h('div', { class: 'meta' }, meta.map((m) => h('span', {}, m))) : null),
        h('span', { class: 'learn-status ' + (STATUS_CLASS[a.status] || 'is-neutral') }, a.label));
    })));
}

export default {
  id: 'learning',
  title: 'Learning',
  async render(el, ctx) {
    const statsPromise = learningStats(ctx.config || {}, false);
    const entries = await ctx.db.getAll('learning');
    const today = dateKey();
    const topics = [...new Set(entries.map((e) => e.topic))].sort();

    // The common case is one row: topic, minutes, Log. Day and note are behind "More options".
    const topic = h('input', { type: 'text', name: 'topic', class: 'grow', placeholder: 'What did you study?', 'aria-label': 'What did you study?', list: 'learning-topics', required: true });
    const minutes = h('input', { type: 'number', name: 'minutes', class: 'minutes-input', min: '1', step: '1', placeholder: 'Min', 'aria-label': 'Minutes', inputmode: 'numeric', required: true });
    const date = h('input', { type: 'date', name: 'date', value: today, max: today });
    const note = h('input', { type: 'text', name: 'note', placeholder: 'Optional' });
    const form = h('form', { class: 'learning-form', onsubmit: async (e) => {
      e.preventDefault();
      const m = parseInt(minutes.value, 10);
      if (!topic.value.trim()) { topic.focus(); return; }
      if (!(m > 0)) { minutes.focus(); return; }
      await ctx.db.put('learning', { id: uid(), topic: topic.value.trim(), minutes: m, date: date.value || today, note: note.value.trim(), createdAt: Date.now() });
      ctx.refresh();
    } },
    h('div', { class: 'row learn-row' }, topic, minutes, h('button', { type: 'submit', class: 'btn primary small' }, 'Log')),
    disclosure('More options', h('div', { class: 'form-grid form-grid-learn2' }, field('Day', date), field('Note', note))),
    h('datalist', { id: 'learning-topics' }, topics.map((t) => h('option', { value: t }))));
    el.append(form);

    // Learning apps tracked on the learning dashboard (behind / on pace, today's work, streak).
    const stats = await statsPromise;
    const dashboardHref = (ctx.config && ctx.config.learningDashboardUrl) || '../learning-dashboard/';
    el.append(appsSection(stats, dashboardHref, today));

    if (!entries.length) { el.append(emptyState('Log what you study and see your week add up.', 'book')); return; }
    const week = weekTotals(entries, today);
    const max = Math.max(1, ...week.byTopic.map(([, m]) => m));
    el.append(h('div', { class: 'learning-week' },
      h('strong', { id: 'learning-week-total', class: 'week-total' }, 'This week: ' + formatMinutes(week.total)),
      h('ul', { class: 'bars' }, week.byTopic.map(([t, m], i) => h('li', { class: 'bar-row', style: `--i:${i}` }, h('span', { class: 'bar-label' }, t),
        h('span', { class: 'bar', role: 'presentation' }, h('span', { class: 'bar-fill', style: `--pct:${(m / max).toFixed(3)}` })),
        h('span', { class: 'bar-value' }, formatMinutes(m)))))));

    // Day by day: every day you logged something, newest first.
    const days = dayGroups(entries);
    const shown = days.slice(0, daysShown);
    el.append(h('h3', { class: 'group-title' }, 'Days you studied'),
      h('div', { class: 'learning-days' }, shown.map((d) => h('section', { class: 'learning-day', dataset: { date: d.date } },
        h('div', { class: 'learning-day-head' }, h('span', { class: 'learning-day-label' }, dayLabel(d.date, today)), h('span', { class: 'entry-min' }, formatMinutes(d.total))),
        h('ul', { class: 'list learning-list' }, d.entries.map((e) => h('li', {},
          h('div', { class: 'grow' }, h('span', { class: 'entry-topic' }, e.topic), e.note ? h('span', { class: 'entry-note' }, e.note) : null),
          h('span', { class: 'entry-min' }, formatMinutes(e.minutes)),
          h('div', { class: 'row-actions' }, iconButton('trash', 'Delete ' + e.topic + ' session', async () => { await ctx.db.delete('learning', e.id); ctx.refresh(); }, 'small danger')))))))));
    const more = [];
    if (days.length > shown.length) more.push(button('Show older days', () => { daysShown += DAYS_STEP; ctx.refresh(); }, 'btn small link show-more', 'chevronDown'));
    if (daysShown > DAYS_STEP && days.length > DAYS_STEP) more.push(button('Show fewer', () => { daysShown = DAYS_STEP; ctx.refresh(); }, 'btn small link show-more'));
    if (more.length) el.append(h('div', { class: 'row learning-more' }, ...more));
  },
};
