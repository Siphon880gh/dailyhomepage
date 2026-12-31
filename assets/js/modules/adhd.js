// ADHD Focus Techniques: static list of technique links, each with an (i) explanation popover.
// The header (i) is added by the shell from `headerInfo`.
import { h, icon, infoButton } from '../dom.js';

const HEADER_INFO = 'ADHD makes it unpredictable what your neurodivergent brain responds to day to day. A technique that works one day may not work the next, so these techniques won\'t work consistently. Keep coming back here to test what works for the current day.';

const TECHNIQUES = [
  {
    name: 'Interval hacking',
    href: 'https://docs.google.com/spreadsheets/d/12kDsyiiyeEgl7t87sRy1TkOd4XH4cRa-/edit?gid=409693151#gid=409693151',
    info: 'Document yourself failing until the brain kicks in.',
  },
  {
    name: 'Hand technique',
    href: 'https://docs.google.com/spreadsheets/d/12kDsyiiyeEgl7t87sRy1TkOd4XH4cRa-/edit?gid=323761575#gid=323761575',
    info: 'Maintains awareness of the tasks you can juggle.',
  },
  {
    name: 'Mosaic Notes',
    href: 'http://localhost:8888/weng/app/mosaic-notes/',
    info: 'Laying it out on a board, categorized into columns and colors, may give you enough of a signal to choose and start a task.',
  },
  {
    name: 'Music to help the brain tone in',
    href: 'http://localhost:8888/weng/app/yt/?filter=ADHD-',
    info: 'Focus music tagged ADHD- (stationary or moving), for when sound is what gets the brain to tone in.',
  },
  {
    name: 'Stickies',
    href: 'shortcuts://run-shortcut?name=Open%20Stickies',
    info: 'Name sections of the monitors with stickies to keep you focused.\nOnly if a stickies exist: CTRL+OPT+CMD+S',
  },
];

export default {
  id: 'adhd',
  title: 'ADHD Focus Techniques',
  icon: 'target',
  insertAfter: 'notes',
  headerInfo: { label: 'About ADHD Focus Techniques', text: HEADER_INFO },
  render(el) {
    el.replaceChildren(h('ul', { class: 'list adhd-list' }, TECHNIQUES.map((t) => {
      const appLink = !/^https?:/i.test(t.href);
      return h('li', { class: 'adhd-row', dataset: { technique: t.name } },
        h('span', { class: 'adhd-item' },
          h('a', {
            class: 'link-label', href: t.href,
            ...(appLink ? {} : { target: '_blank', rel: 'noopener' }),
          }, h('span', {}, t.name), icon('external', 'link-ext')),
          infoButton('About ' + t.name, t.info, 'adhd-info', 'adhd-popover')));
    })));
  },
};
