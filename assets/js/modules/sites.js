import { h, emptyState, button, iconButton, field, icon, openPopoverMenu, openPopover } from '../dom.js';
import { uid } from '../lib/util.js';
import {
  timeSince, intervalShort, lastVisitOf, dueIn, dueAt, isOverdue, sortSites, duration,
  classifyTarget, checkerKind, checkerTarget, checkerDisplayName, logsOf, appendLog, removeLog,
  logSourceLabel, normalizeInterval, migrateInterval, INTERVAL_UNITS, normalizeStartDate, startDateMs,
  rollbackDoneTime, clearDoneRollback,
} from '../lib/visits.js';
import {
  DEFAULT_CATEGORY_ID, normalizeCategories, categoryIdOf, groupByCategory, addCategory,
  renameCategory, deleteCategory, applySeed, normalizeCollapsed, isCollapsed, toggleCollapsed,
  isArchivedCategory, isFixedCategory,
} from '../lib/checkerCategories.js';
import { moveForm } from '../lib/moveForm.js';
import { moveCategory, moveInList, orderCheckers } from '../lib/checkerOrder.js';
import { normalizeMdFile, renderMarkdown, MD_ENDPOINT } from '../lib/markdown.js';

const CATS_KEY = 'sites.categories';
const SEED_HASH_KEY = 'sites.seedHash';
const NEW_CATEGORY = '__new__';
const COLLAPSED_KEY = 'sites.collapsed';
const ORDER_KEY = 'sites.checkerOrder';
export const START_DATE_HINT = 'Scheduled from a start date';

// Imports private/status-checkers.json (via the seed endpoint) when its content hash changes.
// Runs once per page load; a missing file or a failed request leaves local data alone.
let seedSync = null;
function syncSeed(ctx) {
  if (!seedSync) {
    seedSync = (async () => {
      let res;
      try { res = await ctx.api('api/status-checkers-seed.php'); } catch (e) { return; }
      if (!res || !res.ok || !res.hash || !res.seed) return;
      if ((await ctx.db.getSetting(SEED_HASH_KEY, null)) === res.hash) return;
      const existing = await ctx.db.getAll('sites');
      const next = applySeed(res.seed, existing, Date.now());
      const keep = new Set(next.sites.map((x) => x.id));
      for (const old of existing) if (!keep.has(old.id)) await ctx.db.delete('sites', old.id);
      for (const site of next.sites) await ctx.db.put('sites', site);
      await ctx.db.setSetting(CATS_KEY, next.categories);
      await ctx.db.setSetting(SEED_HASH_KEY, res.hash);
    })();
  }
  return seedSync;
}

const KIND_HINTS = { url: 'Web link', deeplink: 'Opens an app', text: 'Text reminder', md: 'Markdown file in private/ (opens in a modal)' };
const MD_ERROR = 'Enter a Markdown file name in private/, like notes.md.';

function recordFromForm(values) {
  const mdFile = normalizeMdFile(values.targetRaw);
  const override = values.kindOverride || 'auto';
  if (override === 'md' || (override === 'auto' && mdFile)) {
    if (!mdFile) return { error: MD_ERROR };
    return { data: {
      title: values.title.trim(),
      interval: values.interval,
      categoryId: values.categoryId || DEFAULT_CATEGORY_ID,
      kind: 'md',
      md: mdFile,
      url: undefined,
      text: undefined,
      note: values.note?.trim() || '',
    } };
  }
  const classified = classifyTarget(values.targetRaw);
  if (!classified.ok) {
    return { error: classified.error === 'unsafe' ? 'That link type is not allowed.' : 'Enter a link, app link, or reminder.' };
  }
  const kind = values.kindOverride && values.kindOverride !== 'auto' ? values.kindOverride : classified.kind;
  const base = {
    title: values.title.trim(),
    interval: values.interval,
    categoryId: values.categoryId || DEFAULT_CATEGORY_ID,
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

function siteForm(initial, categories, onSave, onCancel) {
  const targetVal = h('input', {
    type: 'text', name: 'target', placeholder: 'https://…, obsidian://…, notes.md, or reminder text',
    value: checkerTarget(initial), required: true,
  });
  const title = h('input', { type: 'text', name: 'title', placeholder: 'Name', value: initial.title || '' });
  const iv = normalizeInterval(initial);
  const interval = h('input', { type: 'number', name: 'intervalN', class: 'grow', min: '0', step: 'any', placeholder: 'No reminder', value: iv ? iv.n : '', 'aria-label': 'Remind me every (number)' });
  const unit = h('select', { name: 'intervalUnit', 'aria-label': 'Interval unit' },
    ...INTERVAL_UNITS.map((u) => h('option', { value: u, selected: (iv ? iv.unit : 'days') === u }, u)));
  const currentCat = categoryIdOf(initial, categories);
  const newCatName = h('input', { type: 'text', name: 'newCategory', class: 'grow', placeholder: 'New category name', maxlength: '60', hidden: true, 'aria-label': 'New category name' });
  const category = h('select', { name: 'category', class: 'grow', 'aria-label': 'Category', onchange: () => {
    newCatName.hidden = category.value !== NEW_CATEGORY;
    if (!newCatName.hidden) newCatName.focus();
  } },
  ...categories.map((c) => h('option', { value: c.id, selected: c.id === currentCat }, c.name)),
  h('option', { value: NEW_CATEGORY }, '+ New category…'));
  const kindOverride = h('select', { 'aria-label': 'Entry type' },
    h('option', { value: 'auto', selected: !initial.kind }, 'Auto'),
    h('option', { value: 'url', selected: initial.kind === 'url' }, 'Web link'),
    h('option', { value: 'deeplink', selected: initial.kind === 'deeplink' }, 'App link'),
    h('option', { value: 'text', selected: initial.kind === 'text' }, 'Text'),
    h('option', { value: 'md', selected: initial.kind === 'md' }, 'Markdown file'));
  const kindHint = h('p', { class: 'meta kind-hint' }, '');
  const startDate = h('input', { type: 'date', name: 'startDate', value: normalizeStartDate(initial.startDate) || '' });
  const note = h('textarea', { name: 'note', rows: '2', placeholder: 'Optional note' }, initial.note || '');
  const err = h('p', { class: 'form-error', hidden: true }, '');

  const refreshHint = () => {
    if (kindOverride.value === 'md' || (kindOverride.value === 'auto' && normalizeMdFile(targetVal.value))) {
      kindHint.textContent = normalizeMdFile(targetVal.value) ? KIND_HINTS.md : MD_ERROR;
      return;
    }
    const c = classifyTarget(targetVal.value);
    if (!c.ok) kindHint.textContent = c.error === 'unsafe' ? 'Blocked link type' : '';
    else kindHint.textContent = KIND_HINTS[c.kind] || '';
  };
  targetVal.addEventListener('input', refreshHint);
  kindOverride.addEventListener('change', refreshHint);
  refreshHint();

  return h('form', { class: 'form', onsubmit: (e) => {
    e.preventDefault();
    const n = parseFloat(interval.value);
    if (category.value === NEW_CATEGORY && !newCatName.value.trim()) {
      err.textContent = 'Name the new category.'; err.hidden = false; newCatName.focus(); return;
    }
    const parsed = recordFromForm({
      targetRaw: targetVal.value,
      title: title.value,
      kindOverride: kindOverride.value,
      interval: Number.isFinite(n) && n > 0 ? { n, unit: unit.value } : null,
      categoryId: category.value === NEW_CATEGORY ? null : category.value,
      note: note.value,
    });
    if (!parsed.error) parsed.data.startDate = normalizeStartDate(startDate.value);
    if (parsed.error) { err.textContent = parsed.error; err.hidden = false; targetVal.focus(); return; }
    let data = parsed.data;
    if (!data.title && data.kind === 'text') data = { ...data, title: data.text };
    onSave(data, category.value === NEW_CATEGORY ? newCatName.value : null);
  } },
  field('Name', title),
  field('Link, app link, Markdown file, or text', targetVal),
  kindHint,
  field('Type', kindOverride),
  h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Remind me every'),
    h('div', { class: 'row interval-row' }, interval, unit)),
  h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Start date (optional)'), startDate,
    h('span', { class: 'meta field-hint' }, 'With an interval, reminders repeat from this date: the start date, then every interval after it.')),
  h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Category'),
    h('div', { class: 'row category-row' }, category, newCatName)),
  field('Note', note),
  err,
  h('div', { class: 'row form-actions' },
    h('button', { type: 'submit', class: 'btn primary small' }, initial.id ? 'Save' : 'Add checker'),
    button('Cancel', onCancel, 'btn small link')));
}

function lastCellTitle(site, lv, chromeMs, logs) {
  const parts = [];
  if (lv) parts.push(new Date(lv).toLocaleString());
  if (site.doneRollback) {
    parts.push('A previous done time was restored; only new activity updates it.');
    return parts.join(' · ');
  }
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

// Markdown source modal: reads private/<file>.md through the endpoint and renders it.
// Checkboxes toggle on the page only; nothing is written back to the file.
let mdModal = null;
function closeMdModal() {
  if (!mdModal) return;
  const { dialog, opener } = mdModal;
  mdModal = null;
  dialog.close();
  dialog.remove();
  if (!document.querySelector('dialog[open]')) document.body.classList.remove('has-modal');
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
}

async function openMdModal(site, opener) {
  closeMdModal();
  const file = checkerTarget(site);
  const name = checkerDisplayName(site);
  const body = h('div', { class: 'md-modal-body md-content' }, h('p', { class: 'meta' }, 'Loading…'));
  body.addEventListener('change', (e) => {
    const box = e.target;
    if (!(box instanceof HTMLInputElement) || !box.classList.contains('md-task-check')) return;
    box.closest('.md-task')?.classList.toggle('is-checked', box.checked);
  });
  // A link inside a task item opens in a new tab and must not tick or strike out the checkbox,
  // even if a browser treats the click as activating the surrounding <label>. The link's own
  // navigation is left alone (no preventDefault).
  body.addEventListener('click', (e) => {
    const link = e.target instanceof Element ? e.target.closest('a') : null;
    if (!link || !body.contains(link)) return;
    const task = link.closest('.md-task');
    const box = task?.querySelector('.md-task-check');
    if (!box) return;
    const before = box.checked;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    setTimeout(() => {
      if (box.checked !== before) box.checked = before;
      task.classList.toggle('is-checked', before);
    }, 0);
  });
  const dialog = h('dialog', {
    class: 'md-modal', 'aria-labelledby': 'md-modal-title',
    // A click on the backdrop lands on the <dialog> itself; clicks inside land on its children.
    onclick: (e) => { if (e.target === dialog) closeMdModal(); },
    oncancel: (e) => { e.preventDefault(); closeMdModal(); },
  },
  h('div', { class: 'md-modal-panel' },
    h('div', { class: 'md-modal-head' },
      h('div', { class: 'md-modal-heading' },
        h('h2', { class: 'md-modal-title', id: 'md-modal-title' }, name),
        h('span', { class: 'meta md-modal-file' }, file)),
      iconButton('x', 'Close ' + name, () => closeMdModal(), 'md-modal-close')),
    body));
  document.body.append(dialog);
  dialog.showModal();
  document.body.classList.add('has-modal');
  mdModal = { dialog, opener };
  dialog.querySelector('.md-modal-close').focus({ preventScroll: true });
  let res = null;
  try {
    const r = await fetch(MD_ENDPOINT + '?file=' + encodeURIComponent(file), { cache: 'no-store' });
    res = await r.json();
  } catch (e) { res = null; }
  if (!mdModal || mdModal.dialog !== dialog) return;
  if (res && res.ok && typeof res.markdown === 'string') {
    body.innerHTML = renderMarkdown(res.markdown);
    const firstHeading = body.firstElementChild;
    if (firstHeading && firstHeading.tagName === 'H1' && firstHeading.textContent.trim().toLowerCase() === String(name || '').trim().toLowerCase()) {
      firstHeading.remove();
    }
    if (!body.childNodes.length) body.append(h('p', { class: 'meta' }, 'This Markdown file is empty.'));
  } else {
    body.replaceChildren(h('p', { class: 'form-error md-modal-error', role: 'alert' },
      (res && res.error) || 'Could not load ' + file + '.'));
  }
}

export default {
  id: 'sites',
  title: 'Status Trackers',
  async render(el, ctx) {
    await syncSeed(ctx);
    let sites = await ctx.db.getAll('sites');
    // Older checkers stored a day count in intervalDays; fold it into { n, unit: 'days' }.
    for (const [i, s] of sites.entries()) {
      if (!('intervalDays' in s)) continue;
      sites[i] = migrateInterval(s);
      await ctx.db.put('sites', sites[i]);
    }
    let categories = normalizeCategories(await ctx.db.getSetting(CATS_KEY, []));
    const urlSites = sites.filter((s) => checkerKind(s) === 'url' && checkerTarget(s));
    const history = ctx.getChromeHistory
      ? await ctx.getChromeHistory(urlSites)
      : { available: false, results: {} };
    const now = Date.now();
    const last = {};
    for (const s of sites) last[s.id] = lastVisitOf(s, history.results[s.id] ?? null);

    let editing = null;
    let moving = null;
    let moveToArchived = false; // Archive opens the Move form with Archived preselected
    let logsFor = null;
    let rollbackFor = null;
    let noteFor = null;
    let closeMenu = null;
    let textFlash = null;
    let managing = false;
    let configuring = false;
    let configSaving = false;
    let configMessage = '';
    let checkerOrder = await ctx.db.getSetting(ORDER_KEY, {});
    if (!checkerOrder || typeof checkerOrder !== 'object' || Array.isArray(checkerOrder)) checkerOrder = {};
    let renamingCat = null;
    let confirmCat = null;
    let collapsed = normalizeCollapsed(await ctx.db.getSetting(COLLAPSED_KEY, []));

    // Saves the record, creating a new category first when the form asked for one.
    const withCategory = async (data, newCatName) => {
      if (!newCatName) return data;
      const r = addCategory(categories, newCatName);
      categories = r.categories;
      await ctx.db.setSetting(CATS_KEY, categories);
      return { ...data, categoryId: r.id || DEFAULT_CATEGORY_ID };
    };

    const saveSite = async (site, patch) => {
      const next = { ...site, ...patch };
      delete next.intervalDays;
      if (next.note === '') delete next.note;
      if (next.kind !== 'md') delete next.md;
      if (next.kind === 'md') { delete next.url; delete next.text; }
      if (!next.startDate) delete next.startDate;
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

      // Start-date marker: an icon only; the date itself is never shown on the row.
      const anchorMarker = startDateMs(s) !== null
        ? h('span', { class: 'checker-anchor', title: START_DATE_HINT, role: 'img', 'aria-label': START_DATE_HINT }, icon('calendar'))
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
      } else if (kind === 'md') {
        activator = h('button', {
          type: 'button', class: 'checker-text checker-md', 'aria-haspopup': 'dialog',
          title: 'Open ' + target,
          onclick: async (e) => {
            const opener = e.currentTarget;
            await logClick(s, 'click');
            openMdModal(s, document.querySelector('tr[data-id="' + CSS.escape(s.id) + '"] .checker-md') || opener);
          },
        }, name, h('span', { class: 'checker-app-glyph', title: 'Markdown file' }, icon('note')));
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

      return h('div', { class: 'checker-name' }, activator, anchorMarker, noteIcon);
    };

    function row(s) {
      if (editing === s.id) {
        return h('tr', { class: 'checker-editing' },
          h('td', { colspan: '5' }, siteForm(s, categories, async (v, newCat) => saveSite(s, await withCategory(v, newCat)), () => { editing = null; draw(); })));
      }

      const lv = last[s.id];
      const left = dueIn(s, lv, now);
      const archived = isArchivedCategory(categories.find((c) => c.id === categoryIdOf(s, categories)));
      const overdue = !archived && isOverdue(s, lv, now);
      const logs = logsOf(s);
      const chromeMs = history.results[s.id] ?? null;

      const visitedBtn = overdue
        ? Object.assign(button('Visited', () => logClick(s, 'manual'), 'btn small primary visited-btn', 'check'), { title: 'Mark as visited now' })
        : null;

      const nextInner = archived ? h('span', { class: 'meta' }, 'Archived') : overdue && visitedBtn
        ? h('span', { class: 'checker-next-wrap' },
          h('span', { class: 'checker-next-text' }, duration(left) + ' late'),
          visitedBtn)
        : nextCell(s, left, now);

      const menuBtn = iconButton('more', 'Row menu for ' + checkerDisplayName(s), (e) => {
        if (closeMenu) { closeMenu(); closeMenu = null; return; }
        const items = [];
        if (!overdue) {
          items.push({ label: 'Mark visited', icon: 'check', onclick: () => logClick(s, 'manual') });
        }
        items.push({
          icon: 'note',
          label: s.note ? 'Edit note…' : 'Add note…',
          onclick: () => { noteFor = s.id; logsFor = null; draw(); },
        });
        items.push({
          label: 'Undo logs…',
          icon: 'undo',
          disabled: !logs.length,
          onclick: () => { logsFor = s.id; noteFor = null; draw(); },
        });
        items.push({ label: 'Roll back done time…', icon: 'history', onclick: () => {
          rollbackFor = s.id; noteFor = null; logsFor = null; moving = null; closeMenu = null; draw();
        } });
        items.push({ label: 'Edit', icon: 'pencil', onclick: () => { editing = s.id; draw(); } });
        items.push({ label: 'Move to category…', icon: 'folder', onclick: () => { moving = s.id; moveToArchived = false; closeMenu = null; draw(); } });
        if (!archived) {
          items.push({ label: 'Archive', icon: 'archive', onclick: () => { moving = s.id; moveToArchived = true; closeMenu = null; draw(); } });
        }
        items.push({ label: 'Delete', icon: 'trash', danger: true, onclick: async () => { await ctx.db.delete('sites', s.id); ctx.refresh(); } });
        closeMenu = openPopoverMenu(e.currentTarget, items);
      }, 'small checker-more');

      // Archive opens the same Move form, but with Archived preselected. The form still compares
      // against the checker's current category, so pressing Move archives it.
      const moveFormFor = (site, cats, onMove, onCancel) => {
        const form = moveForm(cats, categoryIdOf(site, cats), 'Move to category', onMove, onCancel);
        const archivedCat = moveToArchived && cats.find(isArchivedCategory);
        if (archivedCat) form.querySelector('select').value = archivedCat.id;
        return form;
      };

      const rows = [
        h('tr', { class: overdue ? 'overdue' : '', dataset: { id: s.id } },
          h('td', { class: 'checker-col-name' },
            h('div', { class: 'checker-name-wrap', title: checkerTarget(s) }, nameCell(s))),
          h('td', { class: 'checker-col-last', title: lastCellTitle(s, lv, chromeMs, logs) },
            lv == null ? '—' : timeSince(lv, now)),
          h('td', { class: 'checker-col-every' }, intervalShort(s)),
          h('td', { class: 'checker-col-next', title: left === null ? '' : new Date(dueAt(s, lv)).toLocaleString() },
            nextInner),
          h('td', { class: 'checker-col-menu' }, menuBtn)),
      ];

      if (rollbackFor === s.id) {
        const times = [...new Set(logs.map((entry) => entry.at).filter((at) =>
          Number.isFinite(at) && at > 0 && at <= now && (lv === null || at < lv)))].sort((a, b) => b - a);
        const choice = h('select', { name: 'previousDone', 'aria-label': 'Previous done time' },
          ...times.map((at) => h('option', { value: String(at) }, new Date(at).toLocaleString())),
          h('option', { value: 'custom' }, 'Choose a date and time…'),
          h('option', { value: 'never' }, 'Never done'));
        const custom = h('input', { type: 'datetime-local', name: 'doneTime', step: '1', 'aria-label': 'Past done date and time' });
        const customField = field('Past date and time (your local time)', custom);
        const syncChoice = () => { customField.hidden = choice.value !== 'custom'; custom.required = !customField.hidden; };
        choice.addEventListener('change', syncChoice);
        syncChoice();
        const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
        const submit = h('button', { type: 'submit', class: 'btn small primary' }, 'Restore done time');
        const restoreHistory = s.doneRollback ? button('Use full history again', async () => {
          try {
            const latest = await ctx.db.get('sites', s.id);
            if (!latest) throw new Error('This checker no longer exists.');
            await ctx.db.put('sites', clearDoneRollback(latest));
            ctx.refresh();
          } catch (err) { error.textContent = err.message; error.hidden = false; }
        }, 'btn small link') : null;
        const form = h('form', { class: 'form rollback-form', onsubmit: async (e) => {
          e.preventDefault();
          submit.disabled = true;
          error.hidden = true;
          try {
            const at = choice.value === 'never' ? null : choice.value === 'custom' ? new Date(custom.value).getTime() : Number(choice.value);
            const latest = await ctx.db.get('sites', s.id);
            if (!latest) throw new Error('This checker no longer exists.');
            await ctx.db.put('sites', rollbackDoneTime(latest, at, chromeMs));
            ctx.refresh();
          } catch (err) { error.textContent = err.message; error.hidden = false; submit.disabled = false; }
        } },
        h('p', { class: 'cat-manage-title' }, 'Roll back done time'),
        h('p', { class: 'meta' }, 'Current: ' + (lv === null ? 'Never done' : new Date(lv).toLocaleString())),
        field('Previous done time', choice), customField,
        h('p', { class: 'meta' }, 'History is kept. The due time will use your restored time until a new visit or completion. “Never done” uses the checker’s original start or creation date.'),
        error,
        h('div', { class: 'row form-actions' }, submit, restoreHistory,
          button('Cancel', () => { rollbackFor = null; draw(); }, 'btn small link')));
        rows.push(h('tr', { class: 'checker-rollback' }, h('td', { colspan: '5' }, form)));
        requestAnimationFrame(() => { if (choice.isConnected) choice.focus({ preventScroll: true }); });
      }

      if (moving === s.id) {
        rows.push(h('tr', { class: 'checker-move' }, h('td', { colspan: '5' },
          moveFormFor(s, categories, async (categoryId) => {
            await ctx.db.setSetting(CATS_KEY, categories);
            await ctx.db.put('sites', { ...s, categoryId });
            moving = null;
            moveToArchived = false;
            ctx.refresh();
          }, () => { moving = null; moveToArchived = false; draw(); }))));
      }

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
          s.doneRollback ? h('p', { class: 'meta' }, 'A done-time rollback is active. Older entries are kept for reference; undoing them does not change the restored time. Use “Roll back done time…” to change it or use full history again.') : null,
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
      manageBtn.setAttribute('aria-expanded', String(managing));
      manageBtn.classList.toggle('is-on', managing);
      configBtn.setAttribute('aria-expanded', String(configuring));
      configBtn.classList.toggle('is-on', configuring);
      if (configuring) el.append(configurationPanel());
      if (managing) el.append(managePanel());
      if (editing === 'new') {
        el.append(siteForm({}, categories, async (v, newCat) => {
          const rec = { id: uid(), createdAt: Date.now(), ...(await withCategory(v, newCat)) };
          if (!rec.startDate) delete rec.startDate;
          await ctx.db.put('sites', rec);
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
        const late = sortSites(sites, last, now).filter((s) =>
          !isArchivedCategory(categories.find((c) => c.id === categoryIdOf(s, categories))) && isOverdue(s, last[s.id], now));
        el.append(late.length
          ? h('p', { class: 'checkers-summary is-late', role: 'status' }, icon('alert'),
            h('span', {}, h('strong', {}, late.length + ' overdue'), ': ' + late.map(checkerDisplayName).join(', ')))
          : h('p', { class: 'checkers-summary is-ok', role: 'status' }, icon('check'), h('span', {}, 'We\'re good: nothing overdue')));
        for (const group of groupByCategory(sites, categories)) {
          const headingId = 'checkers-cat-' + group.category.id;
          const isShut = isCollapsed(collapsed, group.category.id);
          const table = h('table', { class: 'checkers', 'aria-labelledby': headingId },
            h('thead', {},
              h('tr', {},
                h('th', { scope: 'col' }, 'Name'),
                h('th', { scope: 'col', class: 'checker-col-last' }, 'Last'),
                h('th', { scope: 'col', class: 'checker-col-every' }, 'Every'),
                h('th', { scope: 'col', class: 'checker-col-next' }, 'Next'),
                h('th', { scope: 'col', class: 'checker-col-menu' }, ''))),
            h('tbody', {}, ...orderCheckers(group.sites, checkerOrder[group.category.id], last, now).flatMap(row)));
          const wrap = h('div', { class: 'checkers-wrap', id: headingId + '-table', hidden: isShut }, table);
          el.append(h('section', { class: 'checkers-group' + (isShut ? ' is-collapsed' : '') + (isArchivedCategory(group.category) ? ' is-archived' : ''), dataset: { category: group.category.id } },
            h('h3', { class: 'checkers-heading', id: headingId },
              h('button', {
                type: 'button', class: 'checkers-heading-btn', 'aria-expanded': String(!isShut), 'aria-controls': headingId + '-table',
                onclick: async () => {
                  collapsed = toggleCollapsed(collapsed, group.category.id);
                  await ctx.db.setSetting(COLLAPSED_KEY, collapsed);
                  draw();
                },
              },
              h('span', { class: 'checkers-heading-label' },
                icon('chevronDown', 'checkers-chevron'),
                h('span', { class: 'checkers-heading-name' }, group.category.name),
                h('span', { class: 'checkers-count', title: group.sites.length + (group.sites.length === 1 ? ' checker' : ' checkers') }, String(group.sites.length))),
)),
            wrap));
        }
      }
      if (sites.length && !history.available) {
        el.append(h('details', { class: 'notice history-notice disclosure' },
          h('summary', {}, icon('info'), h('span', {}, 'Tracking visits from clicks'), icon('chevronDown', 'disclosure-chevron')),
          h('div', { class: 'disclosure-body' }, 'Chrome history isn\'t available' + (history.reason ? ` (${history.reason})` : '') + '. Clicks and marking visited record a visit instead.')));
      }
    }

    const saveCategories = async (next, moved = []) => {
      categories = normalizeCategories(next);
      await ctx.db.setSetting(CATS_KEY, categories);
      for (const m of moved) await ctx.db.put('sites', m);
      ctx.refresh();
    };

    // Category manager: rename or delete (inline confirm; checkers move to Default).
    function managePanel() {
      const counts = {};
      for (const s of sites) { const id = categoryIdOf(s, categories); counts[id] = (counts[id] || 0) + 1; }
      const rows = categories.map((c) => {
        const n = counts[c.id] || 0;
        const countLabel = h('span', { class: 'meta' }, n + (n === 1 ? ' checker' : ' checkers'));
        if (isFixedCategory(c)) {
          return h('li', { class: 'cat-row', dataset: { id: c.id } }, h('span', { class: 'cat-name' }, c.name), countLabel, h('span', { class: 'meta cat-fixed' }, 'Always kept'));
        }
        if (renamingCat === c.id) {
          const input = h('input', { type: 'text', value: c.name, maxlength: '60', 'aria-label': 'Category name', class: 'cat-rename-input grow' });
          setTimeout(() => input.focus(), 0);
          return h('li', { class: 'cat-row', dataset: { id: c.id } },
            h('form', { class: 'row cat-rename', onsubmit: (e) => { e.preventDefault(); renamingCat = null; saveCategories(renameCategory(categories, c.id, input.value)); } },
              input,
              h('button', { type: 'submit', class: 'btn small primary' }, 'Save'),
              button('Cancel', () => { renamingCat = null; draw(); }, 'btn small link')));
        }
        if (confirmCat === c.id) {
          return h('li', { class: 'cat-row cat-confirm', dataset: { id: c.id } },
            h('span', { class: 'cat-question' }, `Delete “${c.name}”?` + (n ? ` Its ${n} checker${n === 1 ? '' : 's'} move to Default.` : '')),
            h('div', { class: 'row' },
              button('Delete', () => { confirmCat = null; const r = deleteCategory(categories, sites, c.id); saveCategories(r.categories, r.moved); }, 'btn small danger cat-delete-confirm'),
              button('Cancel', () => { confirmCat = null; draw(); }, 'btn small link cat-delete-cancel')));
        }
        return h('li', { class: 'cat-row', dataset: { id: c.id } },
          h('span', { class: 'cat-name' }, c.name), countLabel,
          h('span', { class: 'cat-actions' },
            iconButton('pencil', 'Rename ' + c.name, () => { renamingCat = c.id; confirmCat = null; draw(); }, 'small cat-rename-btn'),
            iconButton('trash', 'Delete ' + c.name, () => { confirmCat = c.id; renamingCat = null; draw(); }, 'small cat-delete-btn')));
      });
      return h('div', { class: 'cat-manage' },
        h('p', { class: 'cat-manage-title' }, 'Categories'),
        h('ul', { class: 'cat-list' }, ...rows),
        h('p', { class: 'meta' }, 'Add a category from the checker form. Empty categories stay hidden from the list.'),
        h('div', { class: 'row form-actions' }, button('Done', () => { managing = false; draw(); }, 'btn small')));
    }

    async function saveOrder(key, next, focusKey, direction) {
      if (configSaving) return;
      configSaving = true;
      configMessage = '';
      draw();
      try {
        await ctx.db.setSetting(key, next);
        if (key === CATS_KEY) categories = next;
        else checkerOrder = next;
        configMessage = 'Order saved.';
      } catch (e) {
        configMessage = 'Could not save the order. Please try again.';
      } finally {
        configSaving = false;
        draw();
        const buttons = [...el.querySelectorAll('.order-controls button')].filter((b) => b.dataset.orderKey === focusKey && !b.disabled);
        (buttons.find((b) => b.dataset.direction === String(direction)) || buttons[0] || el.querySelector('.config-done'))?.focus({ preventScroll: true });
      }
    }

    function orderControls(key, name, index, count, onMove) {
      return h('span', { class: 'order-controls' }, ...[-1, 1].map((direction) => iconButton(
        direction === -1 ? 'arrowUp' : 'arrowDown',
        `Move ${name} ${direction === -1 ? 'up' : 'down'}`,
        () => onMove(direction), 'small', {
          disabled: configSaving || (direction === -1 ? index === 0 : index === count - 1),
          dataset: { orderKey: key, direction: String(direction) },
        })));
    }

    function configurationPanel() {
      const movable = categories.filter((c) => !isFixedCategory(c));
      return h('div', { class: 'cat-manage checkers-config', role: 'region', 'aria-label': 'Status Trackers configuration' },
        h('p', { class: 'cat-manage-title' }, 'Configuration'),
        h('p', { class: 'meta' }, 'Use the arrows to arrange sections and their checkers. Changes save automatically. Archived and Default stay pinned at the top.'),
        h('div', { class: 'config-sections' }, ...categories.map((category) => {
          const members = sites.filter((s) => categoryIdOf(s, categories) === category.id);
          const ordered = orderCheckers(members, checkerOrder[category.id], last, now);
          return h('section', { class: 'config-section' + (isArchivedCategory(category) ? ' is-archived' : ''), dataset: { category: category.id } },
            h('div', { class: 'config-section-head' },
              h('h4', {}, category.name),
              isFixedCategory(category) ? h('span', { class: 'meta' }, 'Pinned')
                : orderControls('category:' + category.id, category.name + ' section', movable.findIndex((c) => c.id === category.id), movable.length,
                  (direction) => saveOrder(CATS_KEY, moveCategory(categories, category.id, direction), 'category:' + category.id, direction))),
            ordered.length ? h('ul', { class: 'config-checkers' }, ...ordered.map((s, index) => h('li', { dataset: { id: s.id } },
              h('span', { class: 'grow' }, checkerDisplayName(s)),
              orderControls('checker:' + s.id, checkerDisplayName(s), index, ordered.length, (direction) =>
                saveOrder(ORDER_KEY, { ...checkerOrder, [category.id]: moveInList(ordered, s.id, direction).map((item) => item.id) }, 'checker:' + s.id, direction)))))
              : h('p', { class: 'meta config-empty' }, 'Empty section — hidden from the checker list.'));
        })),
        h('p', { class: 'meta', role: 'status' }, configSaving ? 'Saving…' : configMessage),
        button('Done', () => { configuring = false; draw(); configBtn.focus(); }, 'btn small config-done'));
    }

    const manageBtn = iconButton('folder', 'Manage categories', () => { managing = !managing; configuring = false; renamingCat = null; confirmCat = null; draw(); }, 'checkers-categories-btn');
    const configBtn = iconButton('sliders', 'Configuration', () => { configuring = !configuring; managing = false; editing = null; draw(); }, 'checkers-config-btn');
    ctx.setTools(manageBtn, iconButton('plus', 'Add checker', () => { editing = 'new'; configuring = false; draw(); }), configBtn);
    draw();
  },
};
