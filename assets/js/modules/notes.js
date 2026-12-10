import { h, button, iconButton, field, icon, panelToggle, openPopover } from '../dom.js';
import { uid } from '../lib/util.js';
import { parseTags, splitTags, filterNotes, sortNotes, collectFolders, collectTags } from '../lib/notes.js';

// Filter state survives module re-renders within the session.
const view = { query: '', folder: '', tag: '', filtersOpen: false };

const NOTE_APPS = [
  { name: 'Evernote', href: 'evernote://', image: 'assets/images/apps/evernote.png' },
  { name: 'UpNote', href: 'upnote://x-callback-url/view?mode=all_notes', image: 'assets/images/apps/upnote.png' },
];

const ORGANIZER_APPS = [
  {
    name: 'Scatter Notes', href: 'http://localhost:8888/weng/app/adhd/scattered-notes/', newTab: true, icon: 'layers', tone: 'scatter',
    description: 'Brain-dump the notes you capture on the fly—in the bathroom, while jogging, or around town. AI organizes them into categories and brings related notes together.',
  },
  {
    name: 'Mosaic Notes', href: 'http://localhost:8888/weng/app/mosaic-notes/', newTab: true, icon: 'layout', tone: 'mosaic',
    description: 'A visual drawing board for your notes. Drag and drop notes as sticky notes, use colors, and move them into different columns to organize your information visually.',
  },
];

function appShortcuts(apps, label) {
  return h('nav', { class: 'note-apps', 'aria-label': label },
    ...apps.map((app) => {
      const link = h('a', { class: 'note-app-shortcut', href: app.href, title: 'Open ' + app.name + (app.newTab ? ' in a new tab' : ''),
        ...(app.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {}) },
        app.image ? h('img', { src: app.image, alt: '', width: '32', height: '32' })
          : h('span', { class: 'note-app-glyph ' + app.tone }, icon(app.icon)),
        h('span', {}, app.name));
      if (!app.description) return link;
      return h('div', { class: 'note-app-group', role: 'group', 'aria-label': app.name }, link,
        iconButton('info', 'About ' + app.name, (e) => {
          openPopover(e.currentTarget, [
            h('p', { class: 'note-popover-title' }, app.name),
            h('p', { class: 'note-popover-text' }, app.description),
          ], { label: 'About ' + app.name, className: 'note-popover note-app-popover' });
        }, 'note-app-info', { 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }));
    }));
}

function noteSection({ id, title, description, action = null }, ...children) {
  return h('section', { class: 'notes-section', 'aria-labelledby': id },
    h('header', { class: 'notes-section-head' },
      h('div', { class: 'notes-section-heading' }, h('h3', { id }, title), action),
      h('p', { class: 'notes-section-description' }, description)),
    ...children);
}

export default {
  id: 'notes',
  title: 'Notes',
  async render(el, ctx) {
    const notes = await ctx.db.getAll('notes');
    let editing = null;

    const quick = h('textarea', { name: 'quick-note', rows: '1', placeholder: 'Jot a reminder for this homepage…', 'aria-label': 'Quick note for Daily Homepage. The first line becomes the title; #tags organize it.' });
    const add = async () => {
      const text = quick.value.trim();
      if (!text) { quick.focus(); return; }
      const [first, ...rest] = text.split('\n');
      const now = Date.now();
      await ctx.db.put('notes', { id: uid(), title: first.trim(), body: rest.join('\n').trim(), tags: parseTags(text), folder: view.folder, pinned: false, createdAt: now, updatedAt: now });
      ctx.refresh();
    };
    quick.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add(); });

    const save = async (n, patch) => { await ctx.db.put('notes', { ...n, ...patch, updatedAt: Date.now() }); ctx.refresh(); };

    function editor(n) {
      const title = h('input', { type: 'text', name: 'title', value: n.title });
      const body = h('textarea', { name: 'body', rows: '4' }, n.body);
      const folder = h('input', { type: 'text', name: 'folder', placeholder: 'None', value: n.folder || '', list: 'note-folders' });
      const tags = h('input', { type: 'text', name: 'tags', placeholder: 'ideas, work', value: (n.tags || []).join(', ') });
      return h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        save(n, { title: title.value.trim() || 'Untitled', body: body.value, folder: folder.value.trim(), tags: [...new Set([...splitTags(tags.value), ...parseTags(title.value + ' ' + body.value)])] });
      } }, field('Title', title), field('Note', body),
      h('div', { class: 'form-grid' }, field('Folder', folder), field('Tags', tags)),
      h('div', { class: 'row form-actions' }, h('button', { type: 'submit', class: 'btn primary small' }, 'Save note'), button('Cancel', () => { editing = null; drawList(); }, 'btn small link')));
    }

    function toolbar() {
      const folders = collectFolders(notes);
      const tags = collectTags(notes);
      const search = h('input', { type: 'search', name: 'note-search', class: 'grow', placeholder: 'Search notes', value: view.query, 'aria-label': 'Search notes' });
      search.addEventListener('input', () => { view.query = search.value; drawList(); });
      const folderSel = h('select', { name: 'note-folder', 'aria-label': 'Folder', onchange: (e) => { view.folder = e.target.value; draw(); } },
        h('option', { value: '' }, 'All folders'), folders.map((f) => h('option', { value: f }, f)));
      folderSel.value = view.folder;
      return h('div', { class: 'notes-tools settings-panel' },
        h('div', { class: 'row' }, h('div', { class: 'input-icon grow' }, icon('search'), search), folderSel),
        tags.length ? h('div', { class: 'row tag-chips', role: 'group', 'aria-label': 'Filter by tag' }, tags.map((t) =>
          h('button', { type: 'button', class: 'chip' + (view.tag === t ? ' active' : ''), 'aria-pressed': String(view.tag === t), dataset: { tag: t }, onclick: () => { view.tag = view.tag === t ? '' : t; draw(); } }, '#' + t))) : null,
        h('datalist', { id: 'note-folders' }, folders.map((f) => h('option', { value: f }))));
    }

    const listEl = h('ul', { class: 'list notes-list' });
    function drawList() {
      const shown = sortNotes(filterNotes(notes, view));
      listEl.replaceChildren(...shown.map((n) => editing === n.id ? h('li', { class: 'editing' }, editor(n)) :
        h('li', { class: 'note' + (n.pinned ? ' pinned' : ''), dataset: { id: n.id } },
          h('button', { type: 'button', class: 'btn icon-btn small pin-btn' + (n.pinned ? ' is-on' : ''), 'aria-pressed': String(!!n.pinned), 'aria-label': (n.pinned ? 'Unpin ' : 'Pin ') + n.title, title: n.pinned ? 'Unpin' : 'Pin to top', onclick: () => save(n, { pinned: !n.pinned }) }, icon('star')),
          h('div', { class: 'grow note-main' }, h('strong', { class: 'note-title' }, n.title),
            n.body ? h('div', { class: 'note-body' }, n.body.slice(0, 160)) : null,
            (n.folder || (n.tags || []).length) ? h('div', { class: 'meta' },
              n.folder ? h('span', { class: 'meta-item' }, icon('folder'), n.folder) : null,
              (n.tags || []).length ? h('span', { class: 'meta-item note-tags' }, (n.tags || []).map((t) => '#' + t).join(' ')) : null) : null),
          h('div', { class: 'row-actions' },
            iconButton('pencil', 'Edit ' + n.title, () => { editing = n.id; drawList(); }, 'small'),
            iconButton('trash', 'Delete ' + n.title, async () => { await ctx.db.delete('notes', n.id); ctx.refresh(); }, 'small danger')))));
      if (!shown.length && notes.length) listEl.append(h('li', { class: 'list-empty' }, 'No notes match. ', button('Clear filters', () => { view.query = ''; view.tag = ''; view.folder = ''; draw(); }, 'btn small link')));
    }

    // Quick add starts as one line; it grows and shows "Add note" once you're writing.
    const quickWrap = h('div', { class: 'quick-add' + (quick.value ? ' is-active' : '') }, quick,
      h('div', { class: 'row quick-add-foot' },
        button('Add note', add, 'btn primary small quick-add-btn', 'plus'),
        h('span', { class: 'hint' }, h('kbd', {}, '⌘'), h('kbd', {}, '↵'), ' to add')));
    const setActive = () => quickWrap.classList.toggle('is-active', document.activeElement === quick || !!quick.value.trim());
    quick.addEventListener('focus', setActive);
    quick.addEventListener('input', setActive);
    // Wait a beat on blur so a click on "Add note" still lands.
    quick.addEventListener('blur', () => setTimeout(setActive, 150));

    function draw() {
      ctx.setTools();
      // Filters belong to the homepage notes section, not to the app shortcuts.
      const filtering = !!(view.query || view.folder || view.tag);
      const tools = toolbar();
      tools.hidden = !(view.filtersOpen || filtering);
      const filterButton = notes.length
        ? panelToggle('filter', filtering ? 'Quick note filters (on)' : 'Search and filter quick notes', tools,
          (open) => { view.filtersOpen = open; }, 'notes-filter-toggle' + (filtering ? ' has-dot' : ''))
        : null;
      el.replaceChildren(
        noteSection({ id: 'notes-apps-title', title: 'Note-taking apps', description: 'Open your notebooks.' },
          appShortcuts(NOTE_APPS, 'Note-taking apps')),
        noteSection({ id: 'notes-organizers-title', title: 'Organize your notes', description: 'Sort captured ideas with AI or a visual board.' },
          appShortcuts(ORGANIZER_APPS, 'Note-organizing apps')),
        noteSection({ id: 'notes-quick-title', title: 'Quick notes', description: 'Reminders saved only to Daily Homepage.', action: filterButton },
          quickWrap,
          notes.length ? tools : null,
          notes.length ? listEl : h('p', { class: 'notes-empty' }, 'Add a reminder above, then pin it to keep it handy.')));
      drawList();
    }
    draw();
  },
};
