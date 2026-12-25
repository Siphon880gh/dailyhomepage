// Self-Care Trackers: static list of links to self-care tracking apps, each with a short description.
import { h, icon } from '../dom.js';

const TRACKERS = [
  {
    name: 'Work/Life/Burnout Balance',
    href: 'https://wengindustries.com/app/persist-tally/?open=balance',
    desc: 'Tracks work, life and burnout balance',
    icon: 'trending',
    tone: 'balance',
  },
  {
    name: 'Nutrients',
    href: 'http://localhost:8888/weng/app/nutrients/',
    desc: 'Tracks nutrients, like MyFitnessPal',
    icon: 'star',
    tone: 'nutrients',
  },
];

export default {
  id: 'selfcare',
  title: 'Self-Care Trackers',
  icon: 'star',
  insertAfter: 'adhd',
  render(el) {
    el.replaceChildren(h('ul', { class: 'list selfcare-list' }, TRACKERS.map((t) =>
      h('li', { class: 'selfcare-row', dataset: { tracker: t.name } },
        h('a', { class: 'selfcare-link', href: t.href, target: '_blank', rel: 'noopener noreferrer' },
          h('span', { class: 'selfcare-glyph ' + t.tone }, icon(t.icon)),
          h('span', { class: 'selfcare-text' },
            h('span', { class: 'link-label' }, h('span', {}, t.name), icon('external', 'link-ext')),
            h('span', { class: 'selfcare-desc' }, t.desc)))))));
  },
};
