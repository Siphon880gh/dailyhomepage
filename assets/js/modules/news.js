import { h, emptyState, button } from '../dom.js';
import { timeSince } from '../lib/visits.js';

export default {
  id: 'news',
  title: 'News',
  async render(el, ctx) {
    const topic = await ctx.db.getSetting('news.topic', '');
    const input = h('input', { type: 'text', name: 'topic', class: 'grow', value: topic, placeholder: 'Topic (blank = top stories)' });
    const settings = h('form', { class: 'row news-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      await ctx.db.setSetting('news.topic', input.value.trim());
      ctx.reload();
    } }, input, h('button', { type: 'submit', class: 'btn small primary' }, 'Save'));
    ctx.setTools(h('span', { class: 'small muted' }, topic || 'Top stories'), button('⚙', () => { settings.hidden = !settings.hidden; }, 'btn link small'));

    const r = await ctx.api('api/news.php?topic=' + encodeURIComponent(topic));
    if (!r.ok) throw new Error(r.error || 'news unavailable');
    el.append(settings);
    if (!r.items.length) { el.append(emptyState('No headlines for this topic.')); return; }
    const now = Date.now();
    el.append(h('ul', { class: 'list headlines' }, r.items.map((it) => h('li', {},
      h('div', {}, h('a', { href: it.link, target: '_blank', rel: 'noopener' }, it.title),
        h('div', { class: 'small muted' }, [it.source, it.published ? timeSince(it.published, now) : ''].filter(Boolean).join(' · ')))))),
    ...(r.stale ? [h('p', { class: 'small muted' }, 'Offline — showing cached headlines')] : []));
  },
};
