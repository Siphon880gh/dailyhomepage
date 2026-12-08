import { h, emptyState, button, iconButton, field, icon, openPopoverMenu, openPopover } from '../dom.js';
import { uid } from '../lib/util.js';
import {
  timeSince, intervalShort, intervalMs, lastVisitOf, dueIn, isOverdue, sortSites, duration,
  classifyTarget, checkerKind, checkerTarget, checkerDisplayName, logsOf, appendLog, removeLog,
  logSourceLabel,
} from '../lib/visits.js';

const KIND_HINTS = { url: 'Web link', deeplink: 'Opens an app', text: 'Text reminder' };

function recordFromForm(values) {
  const classified = classifyTarget(values.targetRaw);
  if (!classified.ok) {
    return { error: classified.error === 'unsafe' ? 'That link type is not allowed.' : 'Enter a link, app link, or reminder.' };
  }
  const kind = values.kindOverride && values.kindOverride !== 'auto' ? values.kindOverride : classified.kind;
  const base = {
    title: values.title.trim(),
    intervalDays: values.intervalDays,
    kind,
    note: values.note?.trim() || '',
  };
  if (kind === 'text') {
    const text = classified.kind === 'text' ? classified.text : values.targetRaw.trim();
    return { data: { ...base, text, url: undefined } };
  }
  const href = classified.kind !== 'text' && classified.href ? classified.href : values.targetRaw.trim();
  return { data: { ...base, url: href, text: undefined } };
}

function siteForm(initial, onSave, onCancel) {
  const targetVal = h('input', {
    type: 'text', name: 'target', placeholder: 'https://…, obsidian://…, or reminder text',
    value: checkerTarget(initial), required: true,
  });
  const title = h('input', { type: 'text', name: 'title', placeholder: 'Name', value: initial.title || '' });
  const interval = h('input', { type: 'number', name: 'intervalDays', min: '0', step: 'any', placeholder: 'No reminder', value: initial.intervalDays ?? '' });
  const kindOverride = h('select', { 'aria-label': 'Entry type' },
    h('option', { value: 'auto', selected: !initial.kind }, 'Auto'),
    h('option', { value: 'url', selected: initial.kind === 'url' }, 'Web link'),
    h('option', { value: 'deeplink', selected: initial.kind === 'deeplink' }, 'App link'),
    h('option', { value: 'text', selected: initial.kind === 'text' }, 'Text'));
  const kindHint = h('p', { class: 'meta kind-hint' }, '');
  const note = h('textarea', { name: 'note', rows: '2', placeholder: 'Optional note' }, initial.note || '');
  const err = h('p', { class: 'form-error', hidden: true }, '');

  const refreshHint = () => {
    const c = classifyTarget(targetVal.value);
    if (!c.ok) kindHint.textContent = c.error === 'unsafe' ? 'Blocked link type' : '';
    else kindHint.textContent = KIND_HINTS[c.kind] || '';
  };
  targetVal.addEventListener('input', refreshHint);
  refreshHint();

  return h('form', { class: 'form', onsubmit: (e) => {
    e.preventDefault();
    const iv = parseFloat(interval.value);
    const parsed = recordFromForm({
      targetRaw: targetVal.value,
      title: title.value,
      kindOverride: kindOverride.value,
      intervalDays: Number.isFinite(iv) && iv > 0 ? iv : null,
      note: note.value,
    });
    if (parsed.error) { err.textContent = parsed.error; err.hidden = false; targetVal.focus(); return; }
    let data = parsed.data;
    if (!data.title && data.kind === 'text') data = { ...data, title: data.text };
    onSave(data);
  } },
  field('Name', title),
  field('Link, app link, or text', targetVal),
  kindHint,
  field('Type', kindOverride),
  field('Remind me every (days)', interval),
  field('Note', note),
  err,
  h('div', { class: 'row form-actions' },
    h('button', { type: 'submit', class: 'btn primary small' }, initial.id ? 'Save' : 'Add checker'),
    button('Cancel', onCancel, 'btn small link')));
}

function lastCellTitle(site, lv, chromeMs, logs) {
  const parts = [];
  if (lv) parts.push(new Date(lv).toLocaleString());
  const maxLog = logs.length ? Math.max(...logs.map((e) => e.at)) : null;
  if (chromeMs && (!maxLog || chromeMs > maxLog)) {
    parts.push('Chrome history: ' + new Date(chromeMs).toLocaleString());
  }
  const lastLog = logs[logs.length - 1];
  if (lastLog) parts.push(logSourceLabel(lastLog.source));
  return parts.join(' · ') || '';
}

function nextCell(site, left, now) {
  if (left === null) return h('span', { class: 'checker-next' }, '—');
  if (left < 0) {
    return h('span', { class: 'checker-next is-late' }, icon('alert'), duration(left) + ' late');
  }
  return h('span', { class: 'checker-next' }, 'in ' + duration(left));
}

export default {
  id: 'sites',
  title: 'Status Checkers',
  async render(el, ctx) {
    let sites = await ctx.db.getAll('sites');
    const urlSites = sites.filter((s) => checkerKind(s) === 'url' && checkerTarget(s));
    const history = ctx.getChromeHistory
      ? await ctx.getChromeHistory(urlSites)
      : { available: false, results: {} };
    const now = Date.now();
    const last = {};
    for (const s of sites) last[s.id] = lastVisitOf(s, history.results[s.id] ?? null);

    let editing = null;
    let logsFor = null;
    let noteFor = null;
    let closeMenu = null;
    let textFlash = null;

    const saveSite = async (site, patch) => {
      const next = { ...site, ...patch };
      if (next.note === '') delete next.note;
      await ctx.db.put('sites', next);
      ctx.refresh();
    };

    const logClick = async (site, source) => {
      await ctx.db.put('sites', appendLog(site, source, Date.now()));
      ctx.refresh();
    };

    const nameCell = (s) => {
      const name = checkerDisplayName(s);
      const kind = checkerKind(s);
      const target = checkerTarget(s);
      const noteIcon = s.note
        ? h('button', {
          type: 'button', class: 'checker-note-btn',
          'aria-label': 'Show note for ' + name, 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
          onclick: (e) => {
            e.stopPropagation();
            openPopover(e.currentTarget,
              [h('p', { class: 'note-popover-title' }, name), h('p', { class: 'note-popover-text' }, s.note)],
              { label: 'Note for ' + name, className: 'note-popover' });
          },
        }, icon('note'))
        : null;

      let activator;
      if (kind === 'text') {
        activator = h('button', {
          type: 'button', class: 'checker-text' + (textFlash === s.id ? ' is-logged' : ''),
          onclick: async () => {
            await logClick(s, 'click');
            textFlash = s.id;
            draw();
            setTimeout(() => { textFlash = null; draw(); }, 1200);
          },
        }, name);
      } else if (kind === 'deeplink') {
        activator = h('a', {
          class: 'checker-link', href: target, rel: 'noopener',
          onclick: () => logClick(s, 'click'),
          onauxclick: (e) => { if (e.button === 1) logClick(s, 'click'); },
        }, name, h('span', { class: 'checker-app-glyph', title: 'App link' }, icon('app')));
      } else {
        activator = h('a', {
          class: 'checker-link', href: target, target: '_blank', rel: 'noopener',
          onclick: () => logClick(s, 'click'),
          onauxclick: (e) => { if (e.button === 1) logClick(s, 'click'); },
        }, name);
      }

      return h('div', { class: 'checker-name' }, activator, noteIcon);
    };

    function row(s) {
      if (editing === s.id) {
        return h('tr', { class: 'checker-editing' },
          h('td', { colspan: '5' }, siteForm(s, (v) => saveSite(s, v), () => { editing = null; draw(); })));
      }

      const lv = last[s.id];
      const left = dueIn(s, lv, now);
      const overdue = isOverdue(s, lv, now);
      const logs = logsOf(s);
      const chromeMs = history.results[s.id] ?? null;

      const visitedBtn = overdue
        ? Object.assign(button('Visited', () => logClick(s, 'manual'), 'btn small primary visited-btn', 'check'), { title: 'Mark as visited now' })
        : null;

      const nextInner = overdue && visitedBtn
        ? h('span', { class: 'checker-next-wrap' },
          h('span', { class: 'checker-next-text' }, duration(left) + ' late'),
          visitedBtn)
        : nextCell(s, left, now);

      const menuBtn = iconButton('more', 'Row menu for ' + checkerDisplayName(s), (e) => {
        if (closeMenu) { closeMenu(); closeMenu = null; return; }
        const items = [];
        if (!overdue) {
          items.push({ label: 'Mark visited', onclick: () => logClick(s, 'manual') });
        }
        items.push({
          label: s.note ? 'Edit note…' : 'Add note…',
          onclick: () => { noteFor = s.id; logsFor = null; draw(); },
        });
        items.push({
          label: 'Undo logs…',
          disabled: !logs.length,
          onclick: () => { logsFor = s.id; noteFor = null; draw(); },
        });
        items.push({ label: 'Edit', onclick: () => { editing = s.id; draw(); } });
        items.push({ label: 'Delete', danger: true, onclick: async () => { await ctx.db.delete('sites', s.id); ctx.refresh(); } });
        closeMenu = openPopoverMenu(e.currentTarget, items);
      }, 'small checker-more');

      const rows = [
        h('tr', { class: overdue ? 'overdue' : '', dataset: { id: s.id } },
          h('td', { class: 'checker-col-name' },
            h('div', { class: 'checker-name-wrap', title: checkerTarget(s) }, nameCell(s))),
          h('td', { class: 'checker-col-last', title: lastCellTitle(s, lv, chromeMs, logs) },
            lv == null ? '—' : timeSince(lv, now)),
          h('td', { class: 'checker-col-every' }, intervalShort(s)),
          h('td', { class: 'checker-col-next', title: left === null ? '' : new Date((lv ?? s.createdAt) + intervalMs(s)).toLocaleString() },
            nextInner),
          h('td', { class: 'checker-col-menu' }, menuBtn)),
      ];

      if (noteFor === s.id) {
        const ta = h('textarea', { rows: '3' }, s.note || '');
        rows.push(h('tr', { class: 'checker-note-editor' }, h('td', { colspan: '5' },
          h('div', { class: 'form' },
            field('Note', ta),
            h('div', { class: 'row form-actions' },
              h('button', { type: 'button', class: 'btn small primary', onclick: () => saveSite(s, { note: ta.value.trim() }) }, 'Save'),
              button('Cancel', () => { noteFor = null; draw(); }, 'btn small link'))))));
      }

      if (logsFor === s.id) {
        const recent = [...logs].reverse().slice(0, 10);
        const chromeNote = chromeMs && (!logs.length || chromeMs > Math.max(...logs.map((e) => e.at)))
          ? h('p', { class: 'meta' }, 'Chrome history also shows a visit at ' + new Date(chromeMs).toLocaleString() + '.')
          : null;
        rows.push(h('tr', { class: 'checker-logs' }, h('td', { colspan: '5' },
          h('ul', { class: 'checker-log-list' },
            ...recent.map((entry) => h('li', {},
              h('span', {}, logSourceLabel(entry.source) + ' · ' + new Date(entry.at).toLocaleString()),
              h('button', {
                type: 'button', class: 'btn small link',
                onclick: async () => { await ctx.db.put('sites', removeLog(s, entry.id)); ctx.refresh(); },
              }, 'Undo')))),
          chromeNote,
          h('div', { class: 'row form-actions' },
            h('button', {
              type: 'button', class: 'btn small',
              disabled: !logs.length,
              onclick: async () => {
                const tail = logs[logs.length - 1];
                if (!tail) return;
                await ctx.db.put('sites', removeLog(s, tail.id));
                ctx.refresh();
              },
            }, 'Undo last'),
            button('Close', () => { logsFor = null; draw(); }, 'btn small link')))));
      }

      return rows;
    }

    function draw() {
      el.replaceChildren();
      if (editing === 'new') {
        el.append(siteForm({}, async (v) => {
          await ctx.db.put('sites', { id: uid(), createdAt: Date.now(), ...v });
          ctx.refresh();
        }, () => { editing = null; draw(); }));
      }
      if (!sites.length) {
        if (editing !== 'new') {
          el.append(emptyState(
            'Add sites, app links or reminders you want to check on. Set an interval to get nudged when one is overdue.',
            'history',
            button('Add checker', () => { editing = 'new'; draw(); }, 'btn primary small', 'plus')));
        }
      } else {
        const late = sortSites(sites, last, now).filter((s) => isOverdue(s, last[s.id], now));
        el.append(late.length
          ? h('p', { class: 'checkers-summary is-late', role: 'status' }, icon('alert'),
            h('span', {}, h('strong', {}, late.length + ' overdue'), ': ' + late.map(checkerDisplayName).join(', ')))
          : h('p', { class: 'checkers-summary is-ok', role: 'status' }, icon('check'), h('span', {}, 'We\'re good: nothing overdue')));
        const table = h('table', { class: 'checkers' },
          h('thead', {},
            h('tr', {},
              h('th', { scope: 'col' }, 'Name'),
              h('th', { scope: 'col', class: 'checker-col-last' }, 'Last'),
              h('th', { scope: 'col', class: 'checker-col-every' }, 'Every'),
              h('th', { scope: 'col', class: 'checker-col-next' }, 'Next'),
              h('th', { scope: 'col', class: 'checker-col-menu' }, ''))),
          h('tbody', {}, ...sortSites(sites, last, now).flatMap(row)));
        el.append(h('div', { class: 'checkers-wrap' }, table));
      }
      if (sites.length && !history.available) {
        el.append(h('details', { class: 'notice history-notice disclosure' },
          h('summary', {}, icon('info'), h('span', {}, 'Tracking visits from clicks'), icon('chevronDown', 'disclosure-chevron')),
          h('div', { class: 'disclosure-body' }, 'Chrome history isn\'t available' + (history.reason ? ` (${history.reason})` : '') + '. Clicks and marking visited record a visit instead.')));
      }
    }

    ctx.setTools(iconButton('plus', 'Add checker', () => { editing = 'new'; draw(); }));
    draw();
  },
};